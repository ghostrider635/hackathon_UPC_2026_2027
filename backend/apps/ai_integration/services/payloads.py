"""
Construction des payloads SORTANTS vers l'IA, avec minimisation garantie :
aucun mot de passe, PIN, OTP, jeton, ni SQL/entrée brute. `assert_minimized`
bloque l'envoi si une clé sensible apparaît (défense en profondeur).

⚠️ POINT DE COUPLAGE IA : voir docs/API_CONTRACT.md §2.
"""
from __future__ import annotations

from datetime import timedelta

from django.db.models import Avg
from django.utils import timezone

from apps.core.enums import SecurityEventType, TransactionStatus
from apps.core.exceptions import SensitiveDataError
from apps.core.utils import find_sensitive_keys, to_jsonable

SCHEMA_VERSION = "1.0"


def assert_minimized(payload: dict) -> dict:
    leaked = find_sensitive_keys(payload)
    if leaked:
        raise SensitiveDataError(f"Payload IA refusé, champs sensibles : {leaked}")
    return payload


def _beneficiary_age_hours(customer, destination, now):
    from apps.accounts.models import Beneficiary

    created = (Beneficiary.objects.filter(customer=customer, account=destination)
               .values_list("created_at", flat=True).first())
    return round((now - created).total_seconds() / 3600, 1) if created else None


def _fraud_context(tx) -> dict:
    from apps.security.models import SecurityEvent
    from apps.transactions.models import Transaction

    now = timezone.now()
    source = tx.source_account
    customer = source.customer
    outgoing = Transaction.objects.filter(source_account=source).exclude(pk=tx.pk)
    avg_30d = outgoing.filter(status=TransactionStatus.COMPLETED, created_at__gte=now - timedelta(days=30)).aggregate(
        v=Avg("amount")
    )["v"]
    balance = source.balance
    return {
        "account_age_days": (now - source.created_at).days,
        "account_status": source.status,
        "account_monitored": source.monitoring_active(now),
        "balance_ratio": str(round(tx.amount / balance, 4)) if balance > 0 else "1",
        "avg_amount_30d": str(round(avg_30d, 2)) if avg_30d is not None else None,
        "tx_count_last_hour": outgoing.filter(created_at__gte=now - timedelta(hours=1)).count(),
        "tx_count_last_24h": outgoing.filter(created_at__gte=now - timedelta(hours=24)).count(),
        "new_beneficiary": not outgoing.filter(
            destination_account=tx.destination_account, status=TransactionStatus.COMPLETED
        ).exists(),
        # Ancienneté du bénéficiaire enregistré (None = pas de bénéficiaire enregistré, ex. paiement commerçant)
        "beneficiary_added_hours_ago": _beneficiary_age_hours(customer, tx.destination_account, now),
        "failed_logins_24h": SecurityEvent.objects.filter(
            user=customer.user, event_type=SecurityEventType.LOGIN_FAILED, created_at__gte=now - timedelta(hours=24)
        ).count(),
    }


def build_fraud_payload(tx) -> dict:
    source = tx.source_account
    destination = tx.destination_account
    payload = {
        "schema_version": SCHEMA_VERSION,
        "transaction_id": str(tx.pk),
        "reference": tx.reference,
        "type": tx.type,
        "amount": str(tx.amount),
        "currency": tx.currency,
        "channel": tx.channel,
        "created_at": tx.created_at.isoformat(),
        "customer_id": str(source.customer_id),
        "source_account": {"id": str(source.pk), "masked_number": source.masked_number, "status": source.status},
        "destination_account": {
            "id": str(destination.pk),
            "masked_number": destination.masked_number,
            "status": destination.status,
            "same_customer": destination.customer_id == source.customer_id,
        },
        "client_ip": tx.client_ip,
        "device_id": tx.device_id,
        "context": _fraud_context(tx),
    }
    return assert_minimized(to_jsonable(payload))


def build_cyber_payload(event) -> dict:
    customer = getattr(event.user, "customer", None) if event.user_id else None
    payload = {
        "schema_version": SCHEMA_VERSION,
        "event_id": str(event.pk),
        "event_type": event.event_type,
        "severity": event.severity,
        "occurred_at": event.created_at.isoformat(),
        "source_ip": event.source_ip,
        "path": event.path,
        "customer_id": str(customer.pk) if customer else None,
        "session_id": str(event.session_id) if event.session_id else None,
        "details": event.details,
    }
    return assert_minimized(to_jsonable(payload))


def build_action_result_payload(action) -> dict:
    payload = {
        "schema_version": SCHEMA_VERSION,
        "action_id": action.action_id,
        "action_type": action.action_type,
        "target": {"type": action.target_type, "id": action.target_id},
        "incident_id": action.incident_ref or None,
        "status": action.status,
        "verified": action.verified,
        "state": action.result_state,
        "error_code": action.error_code or None,
        "error_message": action.error_message or None,
        "executed_at": (action.completed_at or timezone.now()).isoformat(),
    }
    return assert_minimized(to_jsonable(payload))


def build_client_response_payload(verification) -> dict:
    payload = {
        "schema_version": SCHEMA_VERSION,
        "verification_id": str(verification.pk),
        "transaction_id": str(verification.transaction_id) if verification.transaction_id else None,
        "customer_id": str(verification.customer_id),
        "response": verification.status,  # CONFIRMED | DENIED | EXPIRED
        "attempts": verification.attempts,
        "requested_by": verification.requested_by,
        "responded_at": (verification.responded_at or timezone.now()).isoformat(),
    }
    return assert_minimized(to_jsonable(payload))
