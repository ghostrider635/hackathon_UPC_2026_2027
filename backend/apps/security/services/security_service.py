"""
Protections locales : événements de sécurité, limitation de débit, incidents.
Fonctionne sans le moteur IA ; l'IA reçoit les événements (minimisés) pour analyse.
"""
from __future__ import annotations

import re
import secrets
from datetime import timedelta

from django.conf import settings
from django.core.cache import cache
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
from apps.core.exceptions import AccountLockedError, RateLimitedError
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


def record_event_throttled(dedupe_key: str, event_type: str, severity: str, *, window_seconds: int = 60,
                           alert_admins: bool = False, **kwargs) -> SecurityEvent | None:
    """OWASP A09 — journalise sans se laisser inonder : au plus un événement par clé et par fenêtre."""
    if not cache.add(f"sev:{dedupe_key}", 1, window_seconds):
        return None
    event = record_event(event_type, severity, **kwargs)
    if alert_admins:
        from apps.notifications.services import notification_service

        notification_service.notify_admins(
            f"Alerte sécurité : {event_type}", f"Source {kwargs.get('ip')} sur {kwargs.get('path', '')}",
            severity=severity, related_type="SECURITY_EVENT", related_id=event.pk,
        )
    return event


# --------------------------------------------------------------------------- #
# OWASP A07 — protection anti brute-force générique (tous comptes, y compris
# inexistants ou administrateurs : pas d'énumération par différence de réponse)
# --------------------------------------------------------------------------- #
def _login_keys(username: str, ip: str | None) -> tuple[str, str, str]:
    user_key = (username or "").strip().lower()[:150]
    return f"login:fail:user:{user_key}", f"login:lock:user:{user_key}", f"login:fail:ip:{ip}"


def check_login_allowed(username: str, ip: str | None) -> None:
    _, lock_key, ip_key = _login_keys(username, ip)
    if ip and (cache.get(ip_key) or 0) >= settings.LOGIN_IP_MAX_FAILURES:
        record_event_throttled(
            f"login-ip:{ip}", SecurityEventType.LOGIN_IP_THROTTLED, RiskLevel.HIGH, ip=ip, path="/api/auth/login",
            details={"failures_window": cache.get(ip_key), "limit": settings.LOGIN_IP_MAX_FAILURES},
        )
        raise RateLimitedError("Trop de tentatives de connexion depuis cette source",
                               details={"retry_after_seconds": settings.LOGIN_IP_WINDOW_MINUTES * 60})
    if cache.get(lock_key):
        raise AccountLockedError()


def register_login_failure(username: str, ip: str | None) -> int:
    fail_key, lock_key, ip_key = _login_keys(username, ip)
    window = settings.LOGIN_IP_WINDOW_MINUTES * 60
    for key in (fail_key, ip_key):
        cache.add(key, 0, window)
        try:
            cache.incr(key)
        except ValueError:
            cache.set(key, 1, window)
    failures = cache.get(fail_key) or 0
    if failures >= settings.LOGIN_MAX_ATTEMPTS:
        cache.set(lock_key, 1, settings.LOGIN_LOCK_MINUTES * 60)
    return failures


def clear_login_failures(username: str) -> None:
    fail_key, lock_key, _ = _login_keys(username, None)
    cache.delete_many([fail_key, lock_key])


# --------------------------------------------------------------------------- #
# OWASP API6 — anti-énumération des numéros de compte (flux « virement »)
# --------------------------------------------------------------------------- #
def _lookup_key(customer) -> str:
    return f"benef-miss:{customer.pk}"


def ensure_beneficiary_lookup_allowed(customer, *, ip: str | None, user=None) -> None:
    misses = cache.get(_lookup_key(customer)) or 0
    if misses >= settings.BENEFICIARY_LOOKUP_MAX_FAILURES:
        record_event_throttled(
            f"benef-enum:{customer.pk}", SecurityEventType.BENEFICIARY_ENUMERATION, RiskLevel.HIGH,
            ip=ip, user=user, window_seconds=settings.BENEFICIARY_LOOKUP_WINDOW_MINUTES * 60,
            details={"customer_id": str(customer.pk), "unknown_beneficiaries": misses},
        )
        raise RateLimitedError("Trop de bénéficiaires inconnus : réessayez plus tard",
                               details={"retry_after_seconds": settings.BENEFICIARY_LOOKUP_WINDOW_MINUTES * 60})


def register_beneficiary_miss(customer) -> None:
    key = _lookup_key(customer)
    cache.add(key, 0, settings.BENEFICIARY_LOOKUP_WINDOW_MINUTES * 60)
    try:
        cache.incr(key)
    except ValueError:
        cache.set(key, 1, settings.BENEFICIARY_LOOKUP_WINDOW_MINUTES * 60)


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
        raise RateLimitedError("Nombre maximal de virements par heure atteint", details={"limit": settings.TRANSFER_MAX_PER_HOUR, "retry_after_seconds": 3600})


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
