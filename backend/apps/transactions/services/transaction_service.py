"""
Cycle de vie d'un virement.

    initiate_transfer
        ├─ contrôles locaux (propriété, statut, solde, plafond, rate limit)   ← aucun débit
        ├─ Transaction PENDING_ANALYSIS (clé d'idempotence)
        └─ run_fraud_analysis ──► IA indisponible : reste PENDING_ANALYSIS, admin notifié, retry
                               └─► apply_fraud_decision
                                     ALLOW   → _settle (re-contrôles sous verrou, débit/crédit atomiques)
                                     VERIFY  → PENDING_VERIFICATION (+ Verification OTP)
                                     SUSPEND → SUSPENDED (revue admin)
                                     REJECT  → REJECTED

Règle d'or : une décision IA n'est qu'une condition NÉCESSAIRE. Le débit n'a lieu que
dans `_settle`, sous verrou ligne, après re-vérification du solde, du statut des
comptes et du plafond.
"""
from __future__ import annotations

import logging
import secrets
import time
from dataclasses import dataclass
from decimal import Decimal

from django.db import IntegrityError, transaction
from django.db.models import F, Sum
from django.utils import timezone

from apps.accounts.models import Account
from apps.ai_integration.models import AIAnalysis
from apps.ai_integration.services.ai_client import AIUnavailableError, get_ai_client
from apps.ai_integration.services.contracts import FraudAnalysisResult
from apps.ai_integration.services.payloads import build_fraud_payload
from apps.audit.services import audit_service
from apps.core.actors import Actor
from apps.core.enums import (
    RISK_ORDER,
    AccountStatus,
    AIDecision,
    AnalysisType,
    IncidentType,
    LedgerDirection,
    Origin,
    RiskLevel,
    TransactionStatus,
)
from apps.core.exceptions import (
    AccountNotOperationalError,
    BusinessRuleError,
    ConflictError,
    DomainError,
    IdempotencyConflictError,
    InsufficientFundsError,
    NotFoundError,
    PermissionDeniedError,
)
from apps.core.utils import fingerprint
from apps.notifications.services import notification_service
from apps.security.services import security_service, verification_service
from apps.transactions.models import LedgerEntry, Transaction

logger = logging.getLogger(__name__)

# Statuts comptant dans le plafond journalier (fonds engagés ou dépensés)
_LIMIT_STATUSES = (
    TransactionStatus.COMPLETED,
    TransactionStatus.PENDING_ANALYSIS,
    TransactionStatus.PENDING_VERIFICATION,
    TransactionStatus.SUSPENDED,
)


@dataclass(frozen=True)
class TransferRequest:
    user: object
    source_account_id: object
    destination_account_number: str
    amount: Decimal
    idempotency_key: str
    currency: str | None = None
    description: str = ""
    channel: str = "WEB"
    client_ip: str | None = None
    device_id: str = ""
    type: str = "TRANSFER"  # TRANSFER | PAYMENT : même circuit de contrôles et d'analyse IA


def _reference() -> str:
    return f"TX-{timezone.now():%Y%m%d}-{secrets.token_hex(4).upper()}"


def _fingerprint(req: TransferRequest) -> str:
    return fingerprint(
        {
            "source": str(req.source_account_id),
            "destination": req.destination_account_number,
            "amount": str(req.amount),
            "currency": req.currency or "",
            "description": req.description,
            "type": req.type,
        }
    )


def _replay(existing: Transaction, expected_fp: str) -> Transaction:
    if existing.request_fingerprint != expected_fp:
        raise IdempotencyConflictError(details={"transaction_id": str(existing.pk)})
    return existing


# --------------------------------------------------------------------------- #
# Contrôles bancaires locaux (jamais contournables par l'IA)
# --------------------------------------------------------------------------- #
def assert_can_debit(account: Account, amount: Decimal) -> None:
    if account.status != AccountStatus.ACTIVE:
        raise AccountNotOperationalError(
            f"Débit interdit : compte {account.status}", details={"account_status": account.status}
        )
    if account.balance < amount:
        raise InsufficientFundsError(details={"available": str(account.balance), "requested": str(amount)})


def assert_can_credit(account: Account) -> None:
    if account.status == AccountStatus.BLOCKED:
        raise AccountNotOperationalError("Crédit interdit : compte bénéficiaire bloqué",
                                         details={"account_status": account.status})


def assert_daily_limit(account: Account, amount: Decimal, exclude_tx_id=None) -> None:
    start = timezone.localtime().replace(hour=0, minute=0, second=0, microsecond=0)
    qs = Transaction.objects.filter(source_account=account, created_at__gte=start, status__in=_LIMIT_STATUSES)
    if exclude_tx_id:
        qs = qs.exclude(pk=exclude_tx_id)
    used = qs.aggregate(total=Sum("amount"))["total"] or Decimal("0")
    if used + amount > account.daily_transfer_limit:
        raise BusinessRuleError(
            "Plafond journalier de virement dépassé", code="DAILY_LIMIT_EXCEEDED",
            details={"limit": str(account.daily_transfer_limit), "used": str(used)},
        )


# --------------------------------------------------------------------------- #
# Initiation
# --------------------------------------------------------------------------- #
def initiate_transfer(req: TransferRequest) -> tuple[Transaction, bool]:
    """Retourne (transaction, created). created=False ⇒ rejeu idempotent."""
    customer = getattr(req.user, "customer", None)
    if customer is None:
        raise PermissionDeniedError("Seul un client peut initier un virement")

    expected_fp = _fingerprint(req)
    existing = Transaction.objects.filter(initiated_by=req.user, idempotency_key=req.idempotency_key).first()
    if existing:
        return _replay(existing, expected_fp), False

    source = Account.objects.filter(pk=req.source_account_id, customer=customer).first()
    if source is None:
        raise NotFoundError("Compte source introuvable")
    security_service.ensure_beneficiary_lookup_allowed(customer, ip=req.client_ip, user=req.user)
    destination = Account.objects.filter(account_number=req.destination_account_number).first()
    if destination is None:
        security_service.register_beneficiary_miss(customer)  # OWASP API6
        raise NotFoundError("Compte bénéficiaire introuvable")
    if destination.pk == source.pk:
        raise BusinessRuleError("Les comptes source et bénéficiaire doivent être différents", code="SAME_ACCOUNT")
    currency = (req.currency or source.currency).upper()
    if currency != source.currency or currency != destination.currency:
        raise BusinessRuleError("Devise incompatible", code="CURRENCY_MISMATCH")

    security_service.ensure_not_rate_limited(ip=req.client_ip, customer=customer, account=source)
    security_service.check_transfer_velocity(customer, ip=req.client_ip, user=req.user)
    assert_can_debit(source, req.amount)
    assert_can_credit(destination)
    assert_daily_limit(source, req.amount)

    try:
        with transaction.atomic():
            tx = Transaction.objects.create(
                reference=_reference(),
                idempotency_key=req.idempotency_key,
                request_fingerprint=expected_fp,
                initiated_by=req.user,
                source_account=source,
                destination_account=destination,
                amount=req.amount,
                currency=currency,
                description=req.description,
                channel=req.channel,
                type=req.type,
                status=TransactionStatus.PENDING_ANALYSIS,
                client_ip=req.client_ip,
                device_id=req.device_id,
            )
            audit_service.record(
                "TRANSFER_INITIATED", actor=Actor.from_user(req.user, req.client_ip), target_type="TRANSACTION",
                target_id=tx.pk, details={"reference": tx.reference, "amount": str(tx.amount), "currency": currency},
            )
    except IntegrityError:
        # Course sur la même clé d'idempotence : on renvoie la transaction gagnante.
        existing = Transaction.objects.filter(initiated_by=req.user, idempotency_key=req.idempotency_key).first()
        if existing is None:
            raise
        return _replay(existing, expected_fp), False

    return run_fraud_analysis(tx), True


# --------------------------------------------------------------------------- #
# Analyse IA
# --------------------------------------------------------------------------- #
def run_fraud_analysis(tx: Transaction) -> Transaction:
    tx.refresh_from_db()
    if tx.status != TransactionStatus.PENDING_ANALYSIS:
        return tx

    payload = build_fraud_payload(tx)
    Transaction.objects.filter(pk=tx.pk).update(analysis_attempts=F("analysis_attempts") + 1)
    started = time.monotonic()
    try:
        result = get_ai_client().analyze_fraud(payload)
    except Exception as exc:  # noqa: BLE001 — OWASP A10 : toute anomalie => repli sûr (aucun débit)
        if not isinstance(exc, AIUnavailableError):
            logger.exception("Erreur inattendue pendant l'analyse IA de %s", tx.reference)
            exc = AIUnavailableError(f"erreur inattendue : {exc.__class__.__name__}")
        AIAnalysis.objects.create(
            analysis_type=AnalysisType.FRAUD, transaction=tx, succeeded=False, request_payload=payload,
            error=str(exc)[:500], latency_ms=int((time.monotonic() - started) * 1000),
        )
        return _handle_ai_unavailable(tx.pk, str(exc))

    AIAnalysis.objects.create(
        analysis_type=AnalysisType.FRAUD, transaction=tx, succeeded=True, external_analysis_id=result.analysis_id,
        decision=result.decision, risk_score=result.risk_score, risk_level=result.risk_level,
        request_payload=payload, response_payload=result.raw, latency_ms=int((time.monotonic() - started) * 1000),
    )
    decision_started = time.monotonic()
    outcome = apply_fraud_decision(tx.pk, result)
    logger.info("transaction_timing reference=%s ai_ms=%.2f decision_db_notifications_ms=%.2f",
                tx.reference, (decision_started-started)*1000, (time.monotonic()-decision_started)*1000)
    return outcome


def _handle_ai_unavailable(tx_id, error: str) -> Transaction:
    """Fallback : aucun débit, transaction conservée en PENDING_ANALYSIS, journalisation, notification."""
    with transaction.atomic():
        tx = Transaction.objects.select_for_update().get(pk=tx_id)
        tx.last_analysis_error = error[:255]
        tx.save(update_fields=["last_analysis_error", "updated_at"])
        audit_service.record(
            "AI_UNAVAILABLE_FALLBACK", actor=Actor.system(), target_type="TRANSACTION", target_id=tx.pk,
            details={"error": error[:255], "attempt": tx.analysis_attempts},
        )
        if tx.analysis_attempts == 1:
            notification_service.notify_client(
                tx.source_account.customer, "Virement en cours de vérification",
                f"Votre virement {tx.reference} est en attente d'analyse de sécurité. Aucun débit n'a été effectué.",
                severity=RiskLevel.LOW, related_type="TRANSACTION", related_id=tx.pk,
            )
            notification_service.notify_admins(
                "IA indisponible — transaction en attente",
                f"{tx.reference} ({tx.amount} {tx.currency}) en PENDING_ANALYSIS : {error[:150]}. "
                f"Retry automatique actif ; validation/rejet manuel possible.",
                severity=RiskLevel.HIGH, related_type="TRANSACTION", related_id=tx.pk,
            )
    logger.warning("IA indisponible pour %s : %s", tx.reference, error)
    return tx


def apply_fraud_decision(tx_id, result: FraudAnalysisResult) -> Transaction:
    with transaction.atomic():
        tx = Transaction.objects.select_for_update().get(pk=tx_id)
        if tx.status != TransactionStatus.PENDING_ANALYSIS:
            # Un agent ou un admin a déjà statué entre-temps : on ne réécrit pas.
            audit_service.record(
                "AI_DECISION_IGNORED", actor=Actor.ai(), target_type="TRANSACTION", target_id=tx.pk,
                details={"decision": result.decision, "current_status": tx.status},
            )
            return tx

        tx.ai_decision = result.decision
        tx.risk_score = result.risk_score
        tx.risk_level = result.risk_level
        tx.ai_analysis_id = result.analysis_id
        tx.decision_reasons = result.reasons
        tx.last_analysis_error = ""
        customer = tx.source_account.customer

        if result.decision == AIDecision.ALLOW:
            tx.save()
            _settle(tx, actor=Actor.ai())
        elif result.decision == AIDecision.VERIFY:
            tx.status = TransactionStatus.PENDING_VERIFICATION
            tx.save()
            verification_service.create_for_transaction(
                tx, requested_by=Origin.AI, reason="Vérification demandée par l'analyse anti-fraude"
            )
        elif result.decision == AIDecision.SUSPEND:
            tx.status = TransactionStatus.SUSPENDED
            tx.failure_reason = "Suspendue par l'analyse anti-fraude"
            tx.save()
            notification_service.notify_client(
                customer, "Virement suspendu",
                f"Votre virement {tx.reference} est suspendu pour vérification. Aucun débit n'a été effectué.",
                severity=RiskLevel.MEDIUM, related_type="TRANSACTION", related_id=tx.pk,
            )
        else:  # REJECT
            tx.status = TransactionStatus.REJECTED
            tx.failure_reason = "Rejetée par l'analyse anti-fraude"
            tx.save()
            notification_service.notify_client(
                customer, "Virement refusé", f"Votre virement {tx.reference} a été refusé.",
                severity=RiskLevel.HIGH, related_type="TRANSACTION", related_id=tx.pk,
            )

        if RISK_ORDER[result.risk_level] >= RISK_ORDER[RiskLevel.HIGH]:
            security_service.open_incident(
                incident_type=IncidentType.FRAUD, risk_level=result.risk_level, origin=Origin.AI,
                title=f"Risque de fraude {result.risk_level} sur {tx.reference}",
                description=", ".join(result.reasons), transaction_obj=tx, customer=customer,
                ai_analysis_id=result.analysis_id,
            )

        audit_service.record(
            "AI_DECISION_APPLIED", actor=Actor.ai(), target_type="TRANSACTION", target_id=tx.pk,
            details={"decision": result.decision, "risk_score": str(result.risk_score),
                     "risk_level": result.risk_level, "final_status": tx.status},
        )
    return tx


# --------------------------------------------------------------------------- #
# Règlement (seul endroit où l'argent bouge)
# --------------------------------------------------------------------------- #
def _settle(tx: Transaction, *, actor: Actor) -> None:
    """À appeler dans une transaction atomique avec `tx` verrouillée."""
    locked = {
        a.pk: a
        for a in Account.objects.select_for_update()
        .filter(pk__in=[tx.source_account_id, tx.destination_account_id])
        .order_by("pk")  # ordre de verrouillage déterministe : pas d'interblocage
    }
    source, destination = locked[tx.source_account_id], locked[tx.destination_account_id]

    try:
        assert_can_debit(source, tx.amount)
        assert_can_credit(destination)
        assert_daily_limit(source, tx.amount, exclude_tx_id=tx.pk)
    except DomainError as exc:
        tx.status = TransactionStatus.FAILED
        tx.failure_reason = f"{exc.code}: {exc.message}"[:255]
        tx.save()
        verification_service.cancel_pending_for_transaction(tx)
        notification_service.notify_client(
            source.customer, "Virement non exécuté", f"Votre virement {tx.reference} n'a pas pu être exécuté ({exc.message}).",
            severity=RiskLevel.MEDIUM, related_type="TRANSACTION", related_id=tx.pk,
        )
        audit_service.record(
            "TRANSFER_FAILED", actor=actor, target_type="TRANSACTION", target_id=tx.pk,
            details={"code": exc.code, "message": exc.message},
        )
        return

    source.balance -= tx.amount
    destination.balance += tx.amount
    source.save(update_fields=["balance", "updated_at"])
    destination.save(update_fields=["balance", "updated_at"])
    LedgerEntry.objects.bulk_create(
        [
            LedgerEntry(transaction=tx, account=source, direction=LedgerDirection.DEBIT, amount=tx.amount, balance_after=source.balance),
            LedgerEntry(transaction=tx, account=destination, direction=LedgerDirection.CREDIT, amount=tx.amount, balance_after=destination.balance),
        ]
    )
    tx.status = TransactionStatus.COMPLETED
    tx.executed_at = timezone.now()
    tx.failure_reason = ""
    tx.save()

    notification_service.notify_client(
        source.customer, "Virement effectué", f"Virement {tx.reference} de {tx.amount} {tx.currency} exécuté.",
        related_type="TRANSACTION", related_id=tx.pk,
    )
    if destination.customer_id != source.customer_id:
        notification_service.notify_client(
            destination.customer, "Virement reçu", f"Vous avez reçu {tx.amount} {tx.currency}.",
            related_type="TRANSACTION", related_id=tx.pk,
        )
    audit_service.record(
        "TRANSFER_SETTLED", actor=actor, target_type="TRANSACTION", target_id=tx.pk,
        details={"amount": str(tx.amount), "source_balance_after": str(source.balance),
                 "destination_balance_after": str(destination.balance)},
    )


def _lock(tx_id) -> Transaction:
    tx = Transaction.objects.select_for_update().filter(pk=tx_id).first()
    if tx is None:
        raise NotFoundError("Transaction introuvable")
    return tx


def complete_after_verification(tx_id, *, actor: Actor) -> Transaction:
    with transaction.atomic():
        tx = _lock(tx_id)
        if tx.status != TransactionStatus.PENDING_VERIFICATION:
            raise ConflictError(f"Transaction {tx.status} : confirmation impossible", details={"status": tx.status})
        _settle(tx, actor=actor)
    return tx


# --------------------------------------------------------------------------- #
# Transitions déclenchées par agents IA / administrateurs
# --------------------------------------------------------------------------- #
def _transition(tx_id, *, to: str, allowed_from: tuple, reason: str, actor: Actor, allow_noop: bool = True) -> Transaction:
    with transaction.atomic():
        tx = _lock(tx_id)
        if tx.status == to and allow_noop:
            return tx
        if tx.status not in allowed_from:
            raise ConflictError(
                f"Transition {tx.status} → {to} interdite", code="INVALID_TRANSITION",
                details={"current_status": tx.status, "requested_status": to},
            )
        previous = tx.status
        tx.status = to
        tx.failure_reason = reason[:255]
        tx.save(update_fields=["status", "failure_reason", "updated_at"])
        verification_service.cancel_pending_for_transaction(tx)
        audit_service.record(
            f"TRANSACTION_{to}", actor=actor, target_type="TRANSACTION", target_id=tx.pk,
            details={"from": previous, "reason": reason},
        )
        notification_service.notify_client(
            tx.source_account.customer, f"Virement {tx.reference} : {to}", reason,
            severity=RiskLevel.MEDIUM, related_type="TRANSACTION", related_id=tx.pk,
        )
    return tx


def suspend_transaction(tx_id, *, reason: str, actor: Actor) -> Transaction:
    return _transition(
        tx_id, to=TransactionStatus.SUSPENDED,
        allowed_from=(TransactionStatus.PENDING_ANALYSIS, TransactionStatus.PENDING_VERIFICATION),
        reason=reason, actor=actor,
    )


def reject_transaction(tx_id, *, reason: str, actor: Actor, allow_noop: bool = True) -> Transaction:
    return _transition(
        tx_id, to=TransactionStatus.REJECTED,
        allowed_from=(TransactionStatus.PENDING_ANALYSIS, TransactionStatus.PENDING_VERIFICATION, TransactionStatus.SUSPENDED),
        reason=reason, actor=actor, allow_noop=allow_noop,
    )


def request_verification(tx_id, *, reason: str, origin: str, actor: Actor):
    with transaction.atomic():
        tx = _lock(tx_id)
        if tx.status not in (TransactionStatus.PENDING_ANALYSIS, TransactionStatus.SUSPENDED, TransactionStatus.PENDING_VERIFICATION):
            raise ConflictError(
                f"Vérification impossible sur une transaction {tx.status}", code="INVALID_TRANSITION",
                details={"current_status": tx.status},
            )
        if tx.status != TransactionStatus.PENDING_VERIFICATION:
            previous = tx.status
            tx.status = TransactionStatus.PENDING_VERIFICATION
            tx.save(update_fields=["status", "updated_at"])
            audit_service.record(
                "TRANSACTION_PENDING_VERIFICATION", actor=actor, target_type="TRANSACTION", target_id=tx.pk,
                details={"from": previous, "reason": reason},
            )
        verification = verification_service.create_for_transaction(tx, requested_by=origin, reason=reason)
    return tx, verification


def admin_approve(tx_id, *, admin_actor: Actor, note: str = "") -> Transaction:
    """Intervention humaine (ex. IA en panne). Les contrôles bancaires s'appliquent toujours."""
    with transaction.atomic():
        tx = _lock(tx_id)
        if tx.status not in (TransactionStatus.PENDING_ANALYSIS, TransactionStatus.SUSPENDED):
            raise ConflictError(f"Approbation impossible : transaction {tx.status}", code="INVALID_TRANSITION")
        audit_service.record(
            "TRANSFER_ADMIN_APPROVED", actor=admin_actor, target_type="TRANSACTION", target_id=tx.pk,
            details={"from": tx.status, "note": note},
        )
        _settle(tx, actor=admin_actor)
    return tx


def retry_analysis(tx_id) -> Transaction:
    tx = Transaction.objects.filter(pk=tx_id).first()
    if tx is None:
        raise NotFoundError("Transaction introuvable")
    if tx.status != TransactionStatus.PENDING_ANALYSIS:
        raise ConflictError(f"Transaction {tx.status} : pas d'analyse en attente", code="INVALID_TRANSITION")
    return run_fraud_analysis(tx)


def retry_pending_analyses(limit: int = 50) -> dict:
    pending = list(
        Transaction.objects.filter(status=TransactionStatus.PENDING_ANALYSIS).order_by("created_at").values_list("pk", flat=True)[:limit]
    )
    results = {"processed": 0, "resolved": 0}
    for tx_id in pending:
        tx = run_fraud_analysis(Transaction.objects.get(pk=tx_id))
        results["processed"] += 1
        if tx.status != TransactionStatus.PENDING_ANALYSIS:
            results["resolved"] += 1
        else:
            break  # IA toujours indisponible : inutile d'insister sur le lot
    return results
