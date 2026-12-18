"""
Exécution des actions demandées par les agents IA (POST /api/actions/execute).

Garanties :
* Idempotence : `action_id` unique ; rejeu identique → même résultat ; payload différent → 409.
* Politique : whitelist + cibles autorisées + bornes (policies.py).
* Vérité terrain : après exécution, l'état RÉEL de la cible est relu en base.
  status=SUCCESS uniquement si `verified=True`. Jamais de succès fictif.
* Les actions ne peuvent que RESTREINDRE (jamais débiter, créditer ou débloquer).
"""
from __future__ import annotations

import logging
from dataclasses import dataclass, field
from typing import Any, Callable

from datetime import timedelta

from django.conf import settings
from django.db import IntegrityError, transaction
from django.utils import timezone

from apps.accounts.models import Account, BankSession, Customer
from apps.accounts.services import account_service, session_service
from apps.actions.models import AgentAction
from apps.ai_integration.services import event_dispatcher
from apps.audit.services import audit_service
from apps.core.actors import Actor
from apps.core.enums import (
    AccountStatus,
    ActionStatus,
    Origin,
    RateLimitScope,
    SessionStatus,
    TargetType,
    TransactionStatus,
    VerificationStatus,
)
from apps.core.enums import ActionType as A
from apps.core.enums import RiskLevel, SecurityEventType
from apps.core.exceptions import DomainError, IdempotencyConflictError, NotFoundError, PolicyViolationError
from apps.core.utils import fingerprint, parse_uuid
from apps.notifications.models import Notification
from apps.notifications.services import notification_service
from apps.security.models import Incident
from apps.security.services import security_service
from apps.transactions.models import Transaction
from apps.transactions.services import transaction_service

from . import policies

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class ActionRequest:
    action_id: str
    action_type: str
    target_type: str
    target_id: str
    reason: str
    incident_id: str = ""
    parameters: dict = field(default_factory=dict)
    requested_by: str = "ai-engine"

    def fingerprint(self) -> str:
        return fingerprint(
            {"t": self.action_type, "tt": self.target_type, "ti": self.target_id, "r": self.reason,
             "i": self.incident_id, "p": self.parameters}
        )


@dataclass
class Outcome:
    verified: bool
    state: dict[str, Any]


# --------------------------------------------------------------------------- #
# Résolution des cibles (UUID ou identifiant métier)
# --------------------------------------------------------------------------- #
def _resolve(model, target_id: str, alt_field: str | None, label: str):
    uid = parse_uuid(target_id)
    obj = model.objects.filter(pk=uid).first() if uid else None
    if obj is None and alt_field:
        obj = model.objects.filter(**{alt_field: target_id}).first()
    if obj is None:
        raise NotFoundError(f"{label} introuvable", code="TARGET_NOT_FOUND")
    return obj


def _transaction(target_id: str) -> Transaction:
    return _resolve(Transaction, target_id, "reference", "Transaction")


def _account(target_id: str) -> Account:
    return _resolve(Account, target_id, "account_number", "Compte")


def _customer(target_type: str, target_id: str) -> Customer:
    if target_type == TargetType.CUSTOMER:
        return _resolve(Customer, target_id, "customer_ref", "Client")
    if target_type == TargetType.ACCOUNT:
        return _account(target_id).customer
    if target_type == TargetType.TRANSACTION:
        return _transaction(target_id).source_account.customer
    raise NotFoundError("Cible client non résolue", code="TARGET_NOT_FOUND")


def probe_state(target_type: str, target_id: str) -> dict:
    """Lecture de l'état réel d'une cible (utilisé aussi en cas d'échec)."""
    try:
        if target_type == TargetType.TRANSACTION:
            tx = _transaction(target_id)
            return {"transaction_id": str(tx.pk), "status": tx.status}
        if target_type == TargetType.ACCOUNT:
            acc = _account(target_id)
            return {"account_id": str(acc.pk), "status": acc.status, "monitored": acc.monitoring_active()}
        if target_type == TargetType.SESSION:
            s = _resolve(BankSession, target_id, None, "Session")
            return {"session_id": str(s.pk), "status": s.status}
        if target_type == TargetType.CUSTOMER:
            c = _customer(target_type, target_id)
            return {"customer_id": str(c.pk),
                    "active_sessions": BankSession.objects.filter(user=c.user, status=SessionStatus.ACTIVE).count()}
        if target_type == TargetType.IP:
            rule = security_service.active_rate_limit_rule(RateLimitScope.IP, target_id)
            return {"ip": target_id, "rate_limited": rule is not None}
        if target_type == TargetType.INCIDENT:
            inc = _resolve(Incident, target_id, "reference", "Incident")
            return {"incident": inc.reference, "status": inc.status}
    except DomainError:
        return {"exists": False}
    return {}


# --------------------------------------------------------------------------- #
# Handlers : effectuent l'action PUIS relisent l'état réel
# --------------------------------------------------------------------------- #
def _guard_privileged(user) -> None:
    """OWASP A01/A06 — un agent IA ne peut pas neutraliser les comptes d'administration."""
    if user.is_staff or user.is_superuser:
        raise PolicyViolationError("Cible privilégiée : action réservée à un administrateur humain",
                                   code="PROTECTED_TARGET")


def _revoke_session(req: ActionRequest, params: dict, actor: Actor) -> Outcome:
    session = _resolve(BankSession, req.target_id, None, "Session")
    _guard_privileged(session.user)
    session_service.revoke_session(session.pk, reason=req.reason, actor=actor)
    session.refresh_from_db()
    return Outcome(session.status != SessionStatus.ACTIVE, {"session_id": str(session.pk), "status": session.status})


def _revoke_all_sessions(req: ActionRequest, params: dict, actor: Actor) -> Outcome:
    customer = _customer(req.target_type, req.target_id)
    _guard_privileged(customer.user)
    revoked = session_service.revoke_all_sessions(customer.user, reason=req.reason, actor=actor)
    remaining = BankSession.objects.filter(user=customer.user, status=SessionStatus.ACTIVE).count()
    return Outcome(remaining == 0, {"customer_id": str(customer.pk), "revoked_count": revoked, "active_sessions": remaining})


def _suspend_transaction(req: ActionRequest, params: dict, actor: Actor) -> Outcome:
    tx = transaction_service.suspend_transaction(_transaction(req.target_id).pk, reason=req.reason, actor=actor)
    tx.refresh_from_db()
    return Outcome(tx.status == TransactionStatus.SUSPENDED, {"transaction_id": str(tx.pk), "status": tx.status})


def _reject_transaction(req: ActionRequest, params: dict, actor: Actor) -> Outcome:
    tx = transaction_service.reject_transaction(_transaction(req.target_id).pk, reason=req.reason, actor=actor)
    tx.refresh_from_db()
    return Outcome(tx.status == TransactionStatus.REJECTED, {"transaction_id": str(tx.pk), "status": tx.status})


def _restrict_account(req: ActionRequest, params: dict, actor: Actor) -> Outcome:
    account = account_service.restrict(_account(req.target_id).pk, reason=req.reason, actor=actor)
    account.refresh_from_db()
    return Outcome(
        account.status in (AccountStatus.RESTRICTED, AccountStatus.BLOCKED),
        {"account_id": str(account.pk), "status": account.status},
    )


def _rate_limit_source(req: ActionRequest, params: dict, actor: Actor) -> Outcome:
    if req.target_type == TargetType.IP:
        scope, value = RateLimitScope.IP, params["ip"]
    elif req.target_type == TargetType.CUSTOMER:
        scope, value = RateLimitScope.CUSTOMER, str(_customer(req.target_type, req.target_id).pk)
    else:
        scope, value = RateLimitScope.ACCOUNT, str(_account(req.target_id).pk)
    security_service.add_rate_limit(
        scope, value, minutes=params["duration_minutes"], reason=req.reason, source_action_id=req.action_id, actor=actor
    )
    active = security_service.active_rate_limit_rule(scope, value)
    return Outcome(
        active is not None,
        {"scope": scope, "value": value, "expires_at": active.expires_at.isoformat() if active else None},
    )


def _request_verification(req: ActionRequest, params: dict, actor: Actor) -> Outcome:
    tx, verification = transaction_service.request_verification(
        _transaction(req.target_id).pk, reason=req.reason, origin=Origin.AI, actor=actor
    )
    tx.refresh_from_db()
    verification.refresh_from_db()
    return Outcome(
        tx.status == TransactionStatus.PENDING_VERIFICATION and verification.status == VerificationStatus.PENDING,
        {"transaction_id": str(tx.pk), "status": tx.status, "verification_id": str(verification.pk),
         "expires_at": verification.expires_at.isoformat()},
    )


def _notify_client(req: ActionRequest, params: dict, actor: Actor) -> Outcome:
    customer = _customer(req.target_type, req.target_id)
    notification = notification_service.notify_client(
        customer, params["title"], params["message"], severity=params["severity"],
        related_type=req.target_type, related_id=req.target_id,
    )
    return Outcome(Notification.objects.filter(pk=notification.pk).exists(), {"notification_id": str(notification.pk)})


def _notify_admin(req: ActionRequest, params: dict, actor: Actor) -> Outcome:
    notification = notification_service.notify_admins(
        params["title"], params["message"], severity=params["severity"],
        related_type=req.target_type, related_id=req.target_id,
    )
    return Outcome(Notification.objects.filter(pk=notification.pk).exists(), {"notification_id": str(notification.pk)})


def _monitor_account(req: ActionRequest, params: dict, actor: Actor) -> Outcome:
    account = account_service.start_monitoring(
        _account(req.target_id).pk, hours=params["duration_hours"], reason=req.reason, actor=actor
    )
    account.refresh_from_db()
    return Outcome(
        account.monitoring_active(),
        {"account_id": str(account.pk), "monitored": account.is_monitored,
         "monitoring_until": account.monitoring_until.isoformat() if account.monitoring_until else None},
    )


HANDLERS: dict[str, Callable[[ActionRequest, dict, Actor], Outcome]] = {
    A.REVOKE_SESSION: _revoke_session,
    A.REVOKE_ALL_SESSIONS: _revoke_all_sessions,
    A.SUSPEND_TRANSACTION: _suspend_transaction,
    A.REJECT_TRANSACTION: _reject_transaction,
    A.RESTRICT_ACCOUNT: _restrict_account,
    A.RATE_LIMIT_SOURCE: _rate_limit_source,
    A.REQUEST_VERIFICATION: _request_verification,
    A.NOTIFY_CLIENT: _notify_client,
    A.NOTIFY_ADMIN: _notify_admin,
    A.MONITOR_ACCOUNT: _monitor_account,
}


def _circuit_breaker() -> None:
    """
    OWASP A06 — limite le rayon d'impact d'un agent IA compromis ou défaillant :
    au-delà de AI_ACTION_MAX_PER_MINUTE actions, les suivantes sont refusées et les admins alertés.
    """
    limit = settings.AI_ACTION_MAX_PER_MINUTE
    if limit <= 0:
        return
    recent = AgentAction.objects.filter(created_at__gte=timezone.now() - timedelta(minutes=1)).count()
    if recent > limit:
        security_service.record_event_throttled(
            "agent-circuit-breaker", SecurityEventType.AGENT_ACTION_THROTTLED, RiskLevel.CRITICAL,
            details={"actions_last_minute": recent, "limit": limit}, alert_admins=True,
        )
        raise PolicyViolationError(
            "Disjoncteur : trop d'actions IA sur la dernière minute", code="ACTION_RATE_EXCEEDED",
            details={"limit": limit},
        )


# --------------------------------------------------------------------------- #
# Point d'entrée
# --------------------------------------------------------------------------- #
def execute(req: ActionRequest) -> tuple[AgentAction, bool]:
    """Retourne (action, replayed)."""
    expected_fp = req.fingerprint()
    existing = AgentAction.objects.filter(action_id=req.action_id).first()
    if existing:
        if existing.request_fingerprint != expected_fp:
            raise IdempotencyConflictError(details={"action_id": req.action_id})
        return existing, True

    try:
        with transaction.atomic():
            action = AgentAction.objects.create(
                action_id=req.action_id, action_type=req.action_type, target_type=req.target_type,
                target_id=req.target_id, reason=req.reason[:500], incident_ref=req.incident_id[:64],
                parameters=req.parameters, requested_by=req.requested_by[:64], request_fingerprint=expected_fp,
            )
    except IntegrityError:
        existing = AgentAction.objects.get(action_id=req.action_id)
        if existing.request_fingerprint != expected_fp:
            raise IdempotencyConflictError(details={"action_id": req.action_id}) from None
        return existing, True

    actor = Actor.ai(req.requested_by)
    outcome: Outcome | None = None
    try:
        _circuit_breaker()
        params = policies.check(req.action_type, req.target_type, req.target_id, req.reason, req.parameters)
        with transaction.atomic():
            outcome = HANDLERS[req.action_type](req, params, actor)
        action.verified = outcome.verified
        action.result_state = outcome.state
        action.status = ActionStatus.SUCCESS if outcome.verified else ActionStatus.FAILED
        if not outcome.verified:
            action.error_code, action.error_message = "NOT_VERIFIED", "L'état attendu n'a pas pu être constaté"
    except DomainError as exc:
        action.status, action.verified = ActionStatus.FAILED, False
        action.error_code, action.error_message = exc.code, exc.message[:500]
        action.result_state = probe_state(req.target_type, req.target_id)
    except Exception as exc:  # noqa: BLE001
        logger.exception("Action %s en erreur interne", req.action_id)
        action.status, action.verified = ActionStatus.FAILED, False
        action.error_code, action.error_message = "INTERNAL_ERROR", exc.__class__.__name__
        action.result_state = probe_state(req.target_type, req.target_id)

    action.completed_at = timezone.now()
    action.save()
    audit_service.record(
        "AGENT_ACTION_EXECUTED", actor=actor, target_type=req.target_type, target_id=req.target_id,
        details={"action_id": req.action_id, "action_type": req.action_type, "status": action.status,
                 "verified": action.verified, "error_code": action.error_code, "incident": req.incident_id},
    )
    event_dispatcher.enqueue_action_result(action)
    return action, False
