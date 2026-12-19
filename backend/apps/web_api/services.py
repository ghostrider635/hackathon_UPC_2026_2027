"""
Services de la couche d'intégration frontend : uniquement ce qui MANQUAIT au backend
(inscription, bénéficiaires, indicateurs, état IA). Les règles bancaires restent dans les
services métier existants (transaction_service, verification_service, session_service…).
"""
from __future__ import annotations

import secrets
import time
from datetime import datetime, timedelta
from decimal import Decimal

from django.conf import settings
from django.contrib.auth import get_user_model
from django.contrib.auth.password_validation import validate_password
from django.core.cache import cache
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import IntegrityError, transaction
from django.db.models import Count, Q, Sum
from django.db.models.functions import TruncDate
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from apps.accounts.models import Account, BankSession, Beneficiary, Customer
from apps.actions.models import AgentAction
from apps.ai_integration.models import AIAnalysis
from apps.audit.services import audit_service
from apps.core.actors import Actor
from apps.core.enums import (
    INCIDENT_OPEN_STATUSES,
    AccountStatus,
    ActionStatus,
    RiskLevel,
    SecurityEventType,
    SessionStatus,
    TransactionStatus,
    VerificationStatus,
)
from apps.core.exceptions import BusinessRuleError, ConflictError, NotFoundError, PermissionDeniedError
from apps.notifications.services import notification_service
from apps.security.models import Incident, SecurityEvent, Verification
from apps.security.services import security_service
from apps.transactions.models import Transaction

# --------------------------------------------------------------------------- #
# Inscription
# --------------------------------------------------------------------------- #
def _new_account_number(currency: str) -> str:
    for _ in range(20):
        number = f"RS-CD-{secrets.randbelow(9000) + 1000}-{secrets.randbelow(900000) + 100000}-{currency}"
        if not Account.objects.filter(account_number=number).exists():
            return number
    raise ConflictError("Impossible d'attribuer un numéro de compte, réessayez")


def register_customer(*, full_name: str, email: str, username: str, password: str, ip: str | None):
    """Crée l'utilisateur, la fiche client et un compte courant à SOLDE NUL (aucun fonds fictif)."""
    if not settings.SELF_REGISTRATION_ENABLED:
        raise PermissionDeniedError("Inscription en ligne désactivée", code="REGISTRATION_DISABLED")
    User = get_user_model()
    if User.objects.filter(username__iexact=username).exists():
        raise ConflictError("Cet identifiant est déjà utilisé.", code="USERNAME_TAKEN")
    if User.objects.filter(email__iexact=email).exists():
        raise ConflictError("Cette adresse e-mail est déjà utilisée.", code="EMAIL_TAKEN")
    try:
        validate_password(password, user=User(username=username, email=email))
    except DjangoValidationError as exc:
        raise ValidationError({"password": list(exc.messages)}) from exc

    currency = settings.REGISTRATION_ACCOUNT_CURRENCY
    try:
        with transaction.atomic():
            user = User.objects.create_user(username=username, email=email, password=password)
            customer = Customer.objects.create(
                user=user, customer_ref=f"CUS-{secrets.token_hex(4).upper()}", full_name=full_name
            )
            account = Account.objects.create(
                customer=customer, account_number=_new_account_number(currency), currency=currency,
                balance=Decimal("0.00"), status=AccountStatus.ACTIVE,
            )
            audit_service.record(
                "CUSTOMER_REGISTERED", actor=Actor.from_user(user, ip), target_type="CUSTOMER",
                target_id=customer.pk, details={"customer_ref": customer.customer_ref, "account": account.masked_number},
            )
    except IntegrityError as exc:  # course entre deux inscriptions identiques
        raise ConflictError("Cet identifiant est déjà utilisé.", code="USERNAME_TAKEN") from exc

    security_service.record_event(
        SecurityEventType.CUSTOMER_REGISTERED, RiskLevel.LOW, ip=ip, user=user,
        details={"customer_id": str(customer.pk)},
    )
    notification_service.notify_client(
        customer, "Bienvenue chez RawSecure",
        f"Votre compte courant {account.masked_number} est ouvert. Il sera crédité par virement.",
        related_type="ACCOUNT", related_id=account.pk,
    )
    return user


# --------------------------------------------------------------------------- #
# Bénéficiaires
# --------------------------------------------------------------------------- #
def add_beneficiary(*, customer, user, account_number: str, alias: str, ip: str | None) -> Beneficiary:
    """OWASP API6 : la recherche d'un numéro de compte inconnu compte comme une tentative d'énumération."""
    security_service.ensure_beneficiary_lookup_allowed(customer, ip=ip, user=user)
    account = Account.objects.select_related("customer").filter(account_number=account_number.strip().upper()).first()
    if account is None:
        security_service.register_beneficiary_miss(customer)
        raise NotFoundError("Aucun compte RawSecure ne correspond à ce numéro.")
    if account.customer_id == customer.pk:
        raise BusinessRuleError("Vous ne pouvez pas vous ajouter vous-même.", code="SELF_BENEFICIARY")
    try:
        with transaction.atomic():
            beneficiary = Beneficiary.objects.create(customer=customer, account=account, alias=alias)
            audit_service.record(
                "BENEFICIARY_ADDED", actor=Actor.from_user(user, ip), target_type="BENEFICIARY",
                target_id=beneficiary.pk, details={"account": account.masked_number},
            )
    except IntegrityError as exc:
        raise ConflictError("Ce bénéficiaire existe déjà.", code="BENEFICIARY_EXISTS") from exc
    # Signal transmis au cyber_agent : un nouveau bénéficiaire suivi d'un gros virement est un marqueur de fraude
    security_service.record_event(
        SecurityEventType.BENEFICIARY_ADDED, RiskLevel.LOW, ip=ip, user=user,
        details={"beneficiary_id": str(beneficiary.pk), "account": account.masked_number},
    )
    return beneficiary


# --------------------------------------------------------------------------- #
# État du moteur IA (mis en cache : le frontend interroge toutes les 5 s)
# --------------------------------------------------------------------------- #
_AI_CACHE_KEY = "web:ai-health"


def ai_health(*, use_cache: bool = True) -> dict:
    from apps.ai_integration.services.ai_client import AIUnavailableError, get_ai_client

    cached = cache.get(_AI_CACHE_KEY) if use_cache else None
    if cached is not None:
        return cached
    started = time.monotonic()
    try:
        health = get_ai_client().health()
        available = health.get('ollama_available', True) is not False
        error = None if available else 'Ollama ou le modèle est indisponible'
        latency = int((time.monotonic() - started) * 1000)
    except AIUnavailableError as exc:
        available, error, latency = False, str(exc)[:200], None
    except Exception:  # noqa: BLE001 — l'état IA ne doit jamais casser l'écran
        available, error, latency = False, "erreur inattendue du client IA", None
    status = {
        "available": available,
        "latency_ms": latency,
        "last_checked": timezone.now().isoformat(),
        "last_error": error,
        "url": settings.AI_BASE_URL if settings.AI_MODE == "http" else "mock://in-process",
    }
    cache.set(_AI_CACHE_KEY, status, settings.AI_HEALTH_CACHE_SECONDS)
    return status


def reset_ai_health_cache() -> None:
    cache.delete(_AI_CACHE_KEY)


# --------------------------------------------------------------------------- #
# Indicateurs du tableau de bord (calculés sur les données réelles)
# --------------------------------------------------------------------------- #
_STOPPED = (TransactionStatus.SUSPENDED, TransactionStatus.REJECTED)


def _to_usd(amount: Decimal | None, currency: str) -> Decimal:
    if not amount:
        return Decimal("0")
    if currency == "USD":
        return amount
    if currency == "CDF":
        return amount / Decimal(settings.FX_CDF_PER_USD)
    return Decimal("0")  # devise non convertible : exclue de l'indicateur


def _protected_queryset():
    """Fonds protégés = montants bloqués/suspendus par la chaîne de sécurité (pas les échecs de solde)."""
    return Transaction.objects.filter(status__in=_STOPPED).exclude(risk_level="")


def _attacks_queryset():
    return SecurityEvent.objects.filter(severity__in=(RiskLevel.HIGH, RiskLevel.CRITICAL))


def dashboard_stats() -> dict:
    tx_by_status = dict(Transaction.objects.values_list("status").annotate(n=Count("id")).values_list("status", "n"))
    protected = sum(
        (_to_usd(total, currency) for currency, total in
         _protected_queryset().values_list("currency").annotate(t=Sum("amount")).values_list("currency", "t")),
        Decimal("0"),
    )
    verifs = dict(Verification.objects.values_list("status").annotate(n=Count("id")).values_list("status", "n"))
    actions = dict(AgentAction.objects.values_list("status").annotate(n=Count("id")).values_list("status", "n"))
    return {
        "clients": Customer.objects.filter(accounts__merchant__isnull=True).distinct().count(),
        "transactions_total": sum(tx_by_status.values()),
        "transactions_authorized": tx_by_status.get(TransactionStatus.COMPLETED, 0),
        "transactions_suspended": tx_by_status.get(TransactionStatus.SUSPENDED, 0),
        "transactions_rejected": tx_by_status.get(TransactionStatus.REJECTED, 0) + tx_by_status.get(TransactionStatus.FAILED, 0),
        "transactions_pending_analysis": tx_by_status.get(TransactionStatus.PENDING_ANALYSIS, 0),
        "fraud_confirmed": verifs.get(VerificationStatus.DENIED, 0),
        "protected_funds_usd": str(protected.quantize(Decimal("0.01"))),
        "attacks_detected": _attacks_queryset().count(),
        "sessions_revoked": BankSession.objects.filter(status=SessionStatus.REVOKED).count(),
        "accounts_restricted": Account.objects.filter(status__in=(AccountStatus.RESTRICTED, AccountStatus.BLOCKED)).count(),
        "incidents_open": Incident.objects.filter(status__in=INCIDENT_OPEN_STATUSES).count(),
        "incidents_total": Incident.objects.count(),
        "ai_decisions": AIAnalysis.objects.filter(succeeded=True).count(),
        "actions_success": actions.get(ActionStatus.SUCCESS, 0),
        "actions_failed": actions.get(ActionStatus.FAILED, 0),
        "verifications_confirmed": verifs.get(VerificationStatus.CONFIRMED, 0),
        "verifications_denied": verifs.get(VerificationStatus.DENIED, 0),
        "verifications_pending": verifs.get(VerificationStatus.PENDING, 0),
    }


def dashboard_charts(days: int) -> dict:
    today = timezone.localdate()
    start = today - timedelta(days=days - 1)
    since = timezone.make_aware(datetime.combine(start, datetime.min.time()))
    buckets = {start + timedelta(days=i): {"executed": 0, "suspended": 0, "rejected": 0, "pending": 0}
               for i in range(days)}
    mapping = {
        TransactionStatus.COMPLETED: "executed", TransactionStatus.SUSPENDED: "suspended",
        TransactionStatus.REJECTED: "rejected", TransactionStatus.FAILED: "rejected",
        TransactionStatus.PENDING_ANALYSIS: "pending", TransactionStatus.PENDING_VERIFICATION: "pending",
    }
    window = Transaction.objects.filter(created_at__gte=since)
    for day, status, n in (window.annotate(day=TruncDate("created_at")).values_list("day", "status")
                           .annotate(n=Count("id")).values_list("day", "status", "n")):
        if day in buckets and status in mapping:
            buckets[day][mapping[status]] += n

    funds = {day: Decimal("0") for day in buckets}
    for day, currency, total in (_protected_queryset().filter(created_at__gte=since)
                                 .annotate(day=TruncDate("created_at")).values_list("day", "currency")
                                 .annotate(t=Sum("amount")).values_list("day", "currency", "t")):
        if day in funds:
            funds[day] += _to_usd(total, currency)

    risk = dict(window.exclude(risk_level="").values_list("risk_level").annotate(n=Count("id"))
                .values_list("risk_level", "n"))
    attacks = (_attacks_queryset().filter(created_at__gte=since).values_list("event_type")
               .annotate(n=Count("id")).order_by("-n").values_list("event_type", "n"))
    return {
        "transactions_by_day": [{"date": d.isoformat(), **v} for d, v in sorted(buckets.items())],
        "risk_distribution": [{"risk_level": lvl, "count": risk.get(lvl, 0)} for lvl in RiskLevel.values],
        "attacks_by_type": [{"type": t, "count": n} for t, n in attacks],
        "protected_funds": [{"date": d.isoformat(), "amount_usd": str(v.quantize(Decimal("0.01")))}
                            for d, v in sorted(funds.items())],
    }


def incident_related(incident: Incident) -> dict:
    """Éléments réels rattachés à un incident (chronologie du back-office)."""
    events = SecurityEvent.objects.none()
    filters = Q()
    if incident.security_event_id:
        filters |= Q(pk=incident.security_event_id)
    if incident.customer_id:
        window = (incident.created_at - timedelta(hours=1), incident.created_at + timedelta(hours=1))
        filters |= Q(user_id=incident.customer.user_id, created_at__range=window)
    if filters:
        events = SecurityEvent.objects.filter(filters).order_by("created_at")[:30]

    analyses = AIAnalysis.objects.none()
    a_filter = Q()
    if incident.transaction_id:
        a_filter |= Q(transaction_id=incident.transaction_id)
    if incident.security_event_id:
        a_filter |= Q(security_event_id=incident.security_event_id)
    if a_filter:
        analyses = AIAnalysis.objects.filter(a_filter).select_related("transaction", "security_event").order_by("created_at")

    act_filter = Q(incident_ref=incident.reference)
    if incident.transaction_id:
        act_filter |= Q(target_type="TRANSACTION",
                        target_id__in=[str(incident.transaction_id), incident.transaction.reference])
    actions = AgentAction.objects.filter(act_filter).order_by("created_at")
    verifications = (Verification.objects.filter(transaction_id=incident.transaction_id).order_by("created_at")
                     if incident.transaction_id else Verification.objects.none())
    return {"events": events, "analyses": analyses, "actions": actions, "verifications": verifications}
