"""Changements d'état des comptes (ACTIVE / RESTRICTED / BLOCKED) et surveillance."""
from __future__ import annotations

from datetime import timedelta

from django.db import transaction
from django.utils import timezone

from apps.accounts.models import Account
from apps.audit.services import audit_service
from apps.core.actors import Actor
from apps.core.enums import AccountStatus, RiskLevel
from apps.core.exceptions import NotFoundError

_SEVERITY = {AccountStatus.ACTIVE: 0, AccountStatus.RESTRICTED: 1, AccountStatus.BLOCKED: 2}


def _locked(account_id) -> Account:
    account = Account.objects.select_for_update().filter(pk=account_id).first()
    if account is None:
        raise NotFoundError("Compte introuvable")
    return account


def set_status(account_id, new_status: str, *, reason: str, actor: Actor) -> Account:
    """Transition libre — réservée aux administrateurs."""
    from apps.notifications.services import notification_service

    with transaction.atomic():
        account = _locked(account_id)
        previous = account.status
        if previous != new_status:
            account.status = new_status
            account.status_reason = reason[:255]
            account.save(update_fields=["status", "status_reason", "updated_at"])
            audit_service.record(
                "ACCOUNT_STATUS_CHANGED", actor=actor, target_type="ACCOUNT", target_id=account.pk,
                details={"from": previous, "to": new_status, "reason": reason},
            )
            notification_service.notify_client(
                account.customer, "Statut de compte modifié",
                f"Votre compte {account.masked_number} est désormais {new_status}.",
                severity=RiskLevel.MEDIUM, related_type="ACCOUNT", related_id=account.pk,
            )
    return account


def restrict(account_id, *, reason: str, actor: Actor) -> Account:
    """ACTIVE -> RESTRICTED. Ne rétrograde jamais un compte BLOCKED."""
    with transaction.atomic():
        account = _locked(account_id)
        if _SEVERITY[account.status] >= _SEVERITY[AccountStatus.RESTRICTED]:
            return account
        return set_status(account_id, AccountStatus.RESTRICTED, reason=reason, actor=actor)


def start_monitoring(account_id, *, hours: int, reason: str, actor: Actor) -> Account:
    with transaction.atomic():
        account = _locked(account_id)
        until = timezone.now() + timedelta(hours=hours)
        if account.monitoring_until and account.monitoring_until > until:
            until = account.monitoring_until  # ne raccourcit jamais une surveillance en cours
        account.is_monitored = True
        account.monitoring_until = until
        account.monitoring_reason = reason[:255]
        account.save(update_fields=["is_monitored", "monitoring_until", "monitoring_reason", "updated_at"])
        audit_service.record(
            "ACCOUNT_MONITORING_STARTED", actor=actor, target_type="ACCOUNT", target_id=account.pk,
            details={"until": until.isoformat(), "reason": reason},
        )
    return account
