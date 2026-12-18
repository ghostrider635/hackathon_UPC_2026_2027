"""
Protections locales : événements de sécurité, limitation de débit, incidents.
Fonctionne sans le moteur IA ; l'IA reçoit les événements (minimisés) pour analyse.
"""
from __future__ import annotations

import re
import secrets
from datetime import timedelta

from django.conf import settings
from django.db import transaction
from django.utils import timezone

from apps.audit.services import audit_service
from apps.core.actors import Actor
from apps.core.enums import (
    INCIDENT_OPEN_STATUSES,
    RISK_ORDER,
    IncidentType,
    Origin,
    RateLimitScope,
    RiskLevel,
    SecurityEventType,
)
from apps.core.exceptions import RateLimitedError
from apps.core.utils import redact
from apps.security.models import Incident, RateLimitRule, SecurityEvent

# --------------------------------------------------------------------------- #
# Détection d'entrées malveillantes (indicateurs uniquement, pas de payload brut)
# --------------------------------------------------------------------------- #
_PATTERNS: dict[str, re.Pattern] = {
    "SQLI": re.compile(
        r"(\bunion\b[\s\S]+\bselect\b|\bor\b\s+['\"]?\w+['\"]?\s*=\s*['\"]?\w+|'\s*(or|and)\s+'|'\s*;|--\s*$|"
        r";\s*(drop|delete|update|insert|alter)\b|\bsleep\s*\(|\bbenchmark\s*\(|information_schema|\bxp_cmdshell\b)",
        re.IGNORECASE,
    ),
    "XSS": re.compile(r"(<\s*script|javascript\s*:|\bon(error|load|click|mouseover)\s*=|<\s*iframe|<\s*svg[^>]*on)", re.IGNORECASE),
    "PATH_TRAVERSAL": re.compile(r"(\.\./|\.\.\\|%2e%2e(%2f|/)|/etc/passwd)", re.IGNORECASE),
    "CMD_INJECTION": re.compile(r"(;|\|\||&&|`|\$\()\s*(cat|ls|wget|curl|bash|sh|nc|rm|powershell)\b", re.IGNORECASE),
}


def detect_indicators(value: str) -> set[str]:
    if not value or len(value) < 3:
        return set()
    sample = value[:4096]
    return {name for name, pattern in _PATTERNS.items() if pattern.search(sample)}


# --------------------------------------------------------------------------- #
# Événements de sécurité
# --------------------------------------------------------------------------- #
def record_event(
    event_type: str,
    severity: str,
    *,
    ip: str | None = None,
    user=None,
    session=None,
    path: str = "",
    details: dict | None = None,
    analyze: bool = True,
) -> SecurityEvent:
    event = SecurityEvent.objects.create(
        event_type=event_type,
        severity=severity,
        source_ip=ip,
        user=user if getattr(user, "pk", None) else None,
        session=session,
        path=path[:255],
        details=redact(details or {}),
    )
    if analyze:
        from apps.ai_integration.services import event_dispatcher

        event_dispatcher.enqueue_cyber_analysis(event)
    return event


# --------------------------------------------------------------------------- #
# Limitation de débit
# --------------------------------------------------------------------------- #
def active_rate_limit_rule(scope: str, value: str) -> RateLimitRule | None:
    if not value:
        return None
    return (
        RateLimitRule.objects.filter(scope=scope, value=str(value), revoked_at__isnull=True, expires_at__gt=timezone.now())
        .order_by("-expires_at")
        .first()
    )


def ensure_not_rate_limited(*, ip: str | None = None, customer=None, account=None) -> None:
    checks = [(RateLimitScope.IP, ip), (RateLimitScope.CUSTOMER, customer and customer.pk), (RateLimitScope.ACCOUNT, account and account.pk)]
    for scope, value in checks:
        if value and (rule := active_rate_limit_rule(scope, str(value))):
            raise RateLimitedError(
                "Opérations temporairement limitées par les protections de sécurité",
                details={"scope": scope, "until": rule.expires_at.isoformat()},
            )


def add_rate_limit(scope: str, value: str, *, minutes: int, reason: str, source_action_id: str = "", actor: Actor) -> RateLimitRule:
    rule = RateLimitRule.objects.create(
        scope=scope, value=str(value), reason=reason[:500], source_action_id=source_action_id[:64],
        expires_at=timezone.now() + timedelta(minutes=minutes),
    )
    audit_service.record(
        "RATE_LIMIT_ADDED", actor=actor, target_type=scope, target_id=value,
        details={"minutes": minutes, "reason": reason, "rule_id": str(rule.pk)},
    )
    return rule


def check_transfer_velocity(customer, *, ip: str | None, user=None) -> None:
    from apps.transactions.models import Transaction

    since = timezone.now() - timedelta(hours=1)
    count = Transaction.objects.filter(source_account__customer=customer, created_at__gte=since).count()
    if count >= settings.TRANSFER_MAX_PER_HOUR:
        record_event(
            SecurityEventType.TRANSFER_VELOCITY, RiskLevel.HIGH, ip=ip, user=user,
            details={"customer_id": str(customer.pk), "transfers_last_hour": count, "limit": settings.TRANSFER_MAX_PER_HOUR},
        )
        raise RateLimitedError("Nombre maximal de virements par heure atteint", details={"limit": settings.TRANSFER_MAX_PER_HOUR})


# --------------------------------------------------------------------------- #
# Incidents
# --------------------------------------------------------------------------- #
def _incident_reference() -> str:
    return f"INC-{timezone.now():%Y%m%d}-{secrets.token_hex(3).upper()}"


def open_incident(
    *,
    incident_type: str,
    risk_level: str,
    title: str,
    origin: str,
    description: str = "",
    transaction_obj=None,
    customer=None,
    security_event=None,
    ai_analysis_id: str = "",
    actor: Actor | None = None,
) -> Incident:
    """Ouvre un incident, ou réutilise l'incident ouvert lié à la même transaction."""
    from apps.notifications.services import notification_service

    with transaction.atomic():
        if transaction_obj is not None:
            existing = (
                Incident.objects.select_for_update()
                .filter(transaction=transaction_obj, incident_type=incident_type, status__in=INCIDENT_OPEN_STATUSES)
                .first()
            )
            if existing:
                if RISK_ORDER.get(risk_level, 0) > RISK_ORDER.get(existing.risk_level, 0):
                    existing.risk_level = risk_level
                    existing.save(update_fields=["risk_level", "updated_at"])
                return existing

        incident = Incident.objects.create(
            reference=_incident_reference(), incident_type=incident_type, risk_level=risk_level, origin=origin,
            title=title[:200], description=description, transaction=transaction_obj, customer=customer,
            security_event=security_event, ai_analysis_id=(ai_analysis_id or "")[:64],
        )
        audit_service.record(
            "INCIDENT_OPENED", actor=actor or (Actor.ai() if origin == Origin.AI else Actor.system()),
            target_type="INCIDENT", target_id=incident.reference,
            details={"type": incident_type, "risk_level": risk_level, "origin": origin},
        )
        if RISK_ORDER.get(risk_level, 0) >= RISK_ORDER[RiskLevel.HIGH]:
            notification_service.notify_admins(
                f"Incident {incident.reference} ({risk_level})", title, severity=risk_level,
                related_type="INCIDENT", related_id=incident.reference,
            )
    return incident


__all__ = [
    "IncidentType",
    "active_rate_limit_rule",
    "add_rate_limit",
    "check_transfer_velocity",
    "detect_indicators",
    "ensure_not_rate_limited",
    "open_incident",
    "record_event",
]
