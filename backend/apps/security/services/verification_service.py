"""
Vérifications client (Verification : PENDING -> CONFIRMED | DENIED | EXPIRED).
Le code OTP n'est jamais stocké en clair ni envoyé à l'IA.
"""
from __future__ import annotations

import hashlib
import hmac
import logging
import secrets
from datetime import timedelta

from django.conf import settings
from django.db import transaction
from django.utils import timezone

from apps.audit.services import audit_service
from apps.core.actors import Actor
from apps.core.enums import IncidentType, Origin, RiskLevel, SecurityEventType, TransactionStatus, VerificationStatus
from apps.core.exceptions import BusinessRuleError, ConflictError, DomainError, NotFoundError
from apps.security.models import Verification

logger = logging.getLogger(__name__)

CONFIRM = "CONFIRM"
DENY = "DENY"


def _generate_code() -> str:
    return f"{secrets.randbelow(10**6):06d}"


def _hash_code(verification_id, code: str) -> str:
    return hmac.new(settings.SECRET_KEY.encode(), f"{verification_id}:{code}".encode(), hashlib.sha256).hexdigest()


def create_for_transaction(tx, *, requested_by: str, reason: str) -> Verification:
    """Crée (ou renvoie) la vérification PENDING d'une transaction et notifie le client."""
    from apps.notifications.services import notification_service

    existing = Verification.objects.filter(transaction=tx, status=VerificationStatus.PENDING).first()
    if existing:
        return existing

    customer = tx.source_account.customer
    code = _generate_code()
    verification = Verification(
        customer=customer, transaction=tx, reason=reason[:255], requested_by=requested_by,
        max_attempts=settings.VERIFICATION_MAX_ATTEMPTS,
        expires_at=timezone.now() + timedelta(minutes=settings.VERIFICATION_TTL_MINUTES),
    )
    verification.code_hash = _hash_code(verification.id, code)
    verification.save()

    message = (
        f"Confirmez-vous le virement {tx.reference} de {tx.amount} {tx.currency} ? "
        f"Un code de confirmation vous a été envoyé (valide {settings.VERIFICATION_TTL_MINUTES} min)."
    )
    if settings.DEMO_OTP_IN_NOTIFICATION:
        message += f" [DÉMO — code SMS simulé : {code}]"
    if settings.DEBUG:
        logger.warning("[DEMO OTP] verification=%s code=%s", verification.id, code)
    notification_service.notify_client(
        customer, "Confirmation requise", message, severity=RiskLevel.MEDIUM,
        related_type="VERIFICATION", related_id=verification.id,
    )
    audit_service.record(
        "VERIFICATION_REQUESTED", actor=Actor.ai() if requested_by == Origin.AI else Actor.system(),
        target_type="TRANSACTION", target_id=tx.pk, details={"verification_id": str(verification.id), "reason": reason},
    )
    return verification


def _finalize(verification: Verification, status: str) -> None:
    from apps.ai_integration.services import event_dispatcher

    verification.status = status
    verification.responded_at = timezone.now()
    verification.save(update_fields=["status", "responded_at", "attempts"])
    event_dispatcher.enqueue_client_response(verification)


def respond(verification_id, *, user, decision: str, code: str | None = None, ip: str | None = None,
            password: str | None = None) -> Verification:
    """
    Réponse du client. Les erreurs sont levées APRÈS commit de l'état (tentatives, expiration).

    Preuve d'identité : code OTP (`code`) OU ré-authentification par mot de passe (`password`,
    parcours du frontend). En mode mot de passe, la preuve est exigée pour confirmer ET pour contester ;
    chaque échec consomme une tentative (mêmes plafond et conséquences qu'un mauvais code).
    """
    from apps.notifications.services import notification_service
    from apps.security.services import security_service
    from apps.transactions.services import transaction_service

    actor = Actor.from_user(user, ip)
    error: DomainError | None = None

    with transaction.atomic():
        verification = (
            Verification.objects.select_for_update().filter(pk=verification_id, customer__user=user).first()
        )
        if verification is None:
            raise NotFoundError("Vérification introuvable")
        if verification.status != VerificationStatus.PENDING:
            raise ConflictError(f"Vérification déjà {verification.status}", details={"status": verification.status})

        if verification.expires_at <= timezone.now():
            _expire_locked(verification)
            error = BusinessRuleError("Vérification expirée", code="VERIFICATION_EXPIRED")

        elif (password is not None and not user.check_password(password)) or (
            password is None and decision != DENY
            and not (bool(code) and hmac.compare_digest(_hash_code(verification.id, code), verification.code_hash))
        ):
            step_up = password is not None
            if step_up:
                security_service.record_event(
                    SecurityEventType.STEP_UP_FAILED, RiskLevel.MEDIUM, ip=ip, user=user,
                    details={"verification_id": str(verification.id)},
                )
            verification.attempts += 1
            remaining = verification.max_attempts - verification.attempts
            if remaining <= 0:
                _finalize(verification, VerificationStatus.DENIED)
                if verification.transaction_id:
                    transaction_service.suspend_transaction(
                        verification.transaction_id, reason="Trop d'échecs de vérification", actor=Actor.system()
                    )
                notification_service.notify_admins(
                    "Échecs répétés de vérification",
                    f"Vérification {verification.id} : nombre maximal de tentatives atteint.",
                    severity=RiskLevel.HIGH, related_type="VERIFICATION", related_id=verification.id,
                )
                error = BusinessRuleError("Nombre maximal de tentatives atteint", code="VERIFICATION_FAILED")
            else:
                verification.save(update_fields=["attempts"])
                error = BusinessRuleError(
                    "Vérification d'identité échouée : mot de passe incorrect" if step_up else "Code de vérification invalide",
                    code="STEP_UP_FAILED" if step_up else "INVALID_CODE",
                    details={"remaining_attempts": remaining},
                )

        elif decision == DENY:
            _finalize(verification, VerificationStatus.DENIED)
            if verification.transaction_id:
                tx = transaction_service.reject_transaction(
                    verification.transaction_id, reason="Refusée par le client (vérification)", actor=actor
                )
                security_service.open_incident(
                    incident_type=IncidentType.FRAUD, risk_level=RiskLevel.HIGH, origin=Origin.CLIENT,
                    title=f"Le client nie être à l'origine du virement {tx.reference}",
                    transaction_obj=tx, customer=verification.customer, actor=actor,
                )

        else:  # CONFIRM, preuve d'identité valide
            _finalize(verification, VerificationStatus.CONFIRMED)
            if verification.transaction_id:
                transaction_service.complete_after_verification(verification.transaction_id, actor=actor)

        audit_service.record(
            "VERIFICATION_RESPONSE", actor=actor, target_type="VERIFICATION", target_id=verification.id,
            details={"decision": decision, "status": verification.status, "attempts": verification.attempts,
                     "proof": "password" if password is not None else "otp"},
        )

    if error:
        raise error
    return verification


def _expire_locked(verification: Verification) -> None:
    from apps.transactions.services import transaction_service

    _finalize(verification, VerificationStatus.EXPIRED)
    if verification.transaction_id:
        transaction_service.reject_transaction(
            verification.transaction_id, reason="VERIFICATION_EXPIRED", actor=Actor.system(), allow_noop=True
        )


def expire_overdue(customer=None) -> int:
    qs = Verification.objects.filter(status=VerificationStatus.PENDING, expires_at__lte=timezone.now())
    if customer is not None:
        qs = qs.filter(customer=customer)
    count = 0
    for verification_id in qs.values_list("pk", flat=True):
        with transaction.atomic():
            verification = Verification.objects.select_for_update().get(pk=verification_id)
            if verification.status == VerificationStatus.PENDING:
                _expire_locked(verification)
                count += 1
    return count


def cancel_pending_for_transaction(tx) -> int:
    """La transaction a quitté PENDING_VERIFICATION par une autre voie (agent, admin)."""
    if tx.status == TransactionStatus.PENDING_VERIFICATION:
        return 0
    return Verification.objects.filter(transaction=tx, status=VerificationStatus.PENDING).update(
        status=VerificationStatus.EXPIRED, responded_at=timezone.now()
    )
