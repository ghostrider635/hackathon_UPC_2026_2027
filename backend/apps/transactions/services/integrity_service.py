"""
OWASP A08 — contrôle d'intégrité des données financières.

1. Chaîne d'audit SHA-256 intacte.
2. Chaque transaction COMPLETED a exactement un DEBIT et un CREDIT du même montant.
3. Aucune écriture comptable pour une transaction non COMPLETED.
4. Le solde de chaque compte = `balance_after` de sa dernière écriture (si écritures).

Une violation crée un événement INTEGRITY_VIOLATION (CRITICAL) et alerte les admins.
"""
from __future__ import annotations

from django.db.models import Count, OuterRef, Subquery, Sum

from apps.accounts.models import Account
from apps.audit.services import audit_service
from apps.core.enums import LedgerDirection, RiskLevel, SecurityEventType, TransactionStatus
from apps.transactions.models import LedgerEntry, Transaction

MAX_REPORTED = 20


def check_ledger() -> dict:
    issues: list[dict] = []

    completed = Transaction.objects.filter(status=TransactionStatus.COMPLETED).annotate(
        n=Count("ledger_entries"),
        debit=Sum("ledger_entries__amount", filter=_dir(LedgerDirection.DEBIT)),
        credit=Sum("ledger_entries__amount", filter=_dir(LedgerDirection.CREDIT)),
    )
    for tx in completed.iterator():
        if tx.n != 2 or tx.debit != tx.amount or tx.credit != tx.amount:
            issues.append({"type": "UNBALANCED_TRANSACTION", "transaction": tx.reference})

    orphan = LedgerEntry.objects.exclude(transaction__status=TransactionStatus.COMPLETED).values_list(
        "transaction__reference", flat=True
    ).distinct()
    issues += [{"type": "LEDGER_WITHOUT_SETTLEMENT", "transaction": ref} for ref in orphan[:MAX_REPORTED]]

    last_balance = LedgerEntry.objects.filter(account=OuterRef("pk")).order_by("-id").values("balance_after")[:1]
    for account in Account.objects.annotate(ledger_balance=Subquery(last_balance)).filter(ledger_balance__isnull=False):
        if account.ledger_balance != account.balance:
            issues.append({"type": "BALANCE_MISMATCH", "account": account.masked_number,
                           "balance": str(account.balance), "ledger": str(account.ledger_balance)})

    return {"valid": not issues, "issues": issues[:MAX_REPORTED], "issue_count": len(issues)}


def _dir(direction: str):
    from django.db.models import Q

    return Q(ledger_entries__direction=direction)


def run_full_check(*, alert: bool) -> dict:
    audit = audit_service.verify_chain()
    ledger = check_ledger()
    valid = audit["valid"] and ledger["valid"]
    if not valid and alert:
        from apps.security.services import security_service

        security_service.record_event_throttled(
            "integrity-violation", SecurityEventType.INTEGRITY_VIOLATION, RiskLevel.CRITICAL,
            details={"audit_valid": audit["valid"], "ledger_issue_count": ledger["issue_count"]},
            window_seconds=900, alert_admins=True,
        )
    return {"valid": valid, "audit": audit, "ledger": ledger}
