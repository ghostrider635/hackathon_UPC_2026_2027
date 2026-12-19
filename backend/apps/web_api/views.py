"""
API consommée par le frontend RawSecure (contrat : frontend/docs/API_CONTRACT_FRONTEND.md).

Les vues ne contiennent AUCUNE règle bancaire : elles valident l'entrée, appellent les services
métier existants, puis projettent le résultat avec les presenters.
"""
from __future__ import annotations

import re

from django.db.models import Q
from django.http import JsonResponse
from django.utils import timezone
from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.models import Account, Beneficiary
from apps.accounts.serializers import LoginSerializer
from apps.accounts.services import auth_service, session_service
from apps.actions.models import AgentAction
from apps.ai_integration.models import AIAnalysis
from apps.audit.services import audit_service
from apps.core.actors import Actor
from apps.core.authentication import BankSessionAuthentication
from apps.core.enums import BeneficiaryStatus, IncidentStatus, NotificationRecipient, TransactionStatus, TransactionType
from apps.core.exceptions import BusinessRuleError, ConflictError, NotFoundError
from apps.core.permissions import IsBankAdmin, IsBankClient
from apps.core.throttling import (
    IdentityRateThrottle,
    LoginThrottle,
    RegisterThrottle,
    TransferThrottle,
    VerificationThrottle,
)
from apps.core.utils import get_client_ip
from apps.notifications.models import Notification
from apps.security.models import Incident, Verification
from apps.security.services import verification_service
from apps.transactions.models import Transaction
from apps.transactions.services import transaction_service

from . import presenters as p
from . import serializers as s
from . import services

IDEMPOTENCY_KEY = re.compile(r"^[A-Za-z0-9\-_:.]{8,64}$")


def _actor(request) -> Actor:
    return Actor.from_user(request.user, get_client_ip(request))


def _device_id(request) -> str:
    value = request.headers.get("X-Device-Id", "")
    return value[:128] if re.fullmatch(r"[A-Za-z0-9\-_.:]{1,128}", value or "") else ""


def _query(serializer_class, request) -> dict:
    serializer = serializer_class(data=request.query_params)
    serializer.is_valid(raise_exception=True)
    return serializer.validated_data


def _filter_transactions(qs, params: dict):
    if status := params.get("status"):
        qs = qs.filter(status__in=p.TX_STATUS_FILTER[status])
    if kind := params.get("type"):
        qs = qs.filter(type=kind)
    if search := (params.get("search") or "").strip():
        qs = qs.filter(
            Q(reference__icontains=search) | Q(description__icontains=search)
            | Q(destination_account__customer__full_name__icontains=search)
            | Q(source_account__customer__full_name__icontains=search)
            | Q(destination_account__merchant__name__icontains=search)
        )
    return qs


def _page(qs, params: dict, viewer) -> dict:
    page, size = params["page"], params["page_size"]
    total = qs.count()
    rows = list(qs.order_by("-created_at")[(page - 1) * size: page * size])
    return {"items": p.present_transactions(rows, viewer), "total": total, "page": page, "page_size": size}


class ClientView(APIView):
    authentication_classes = [BankSessionAuthentication]
    permission_classes = [IsBankClient]

    @property
    def customer(self):
        return self.request.user.customer


class AdminView(APIView):
    authentication_classes = [BankSessionAuthentication]
    permission_classes = [IsBankAdmin]

    def require_perm(self, perm: str) -> None:
        """OWASP API5 : écriture back-office = permission explicite (pas seulement is_staff)."""
        if not self.request.user.has_perm(perm):
            raise PermissionDenied(f"Permission requise : {perm}")


# --------------------------------------------------------------------------- #
# Authentification
# --------------------------------------------------------------------------- #
class LoginView(APIView):
    """POST /api/auth/login"""

    authentication_classes: list = []
    permission_classes = [AllowAny]
    throttle_classes = [IdentityRateThrottle, LoginThrottle]

    def post(self, request):
        serializer = LoginSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        token, session = auth_service.login(
            username=data["username"], password=data["password"], ip=get_client_ip(request),
            user_agent=request.META.get("HTTP_USER_AGENT", ""),
            device_id=data.get("device_id") or _device_id(request),
        )
        return Response({
            "token": token,
            "token_type": "Bearer",
            "session_id": str(session.pk),
            "expires_at": session.expires_at.isoformat(),
            "user": p.user_dto(session.user),
        })


class RegisterView(APIView):
    """POST /api/auth/register — ouvre un compte courant à solde nul."""

    authentication_classes: list = []
    permission_classes = [AllowAny]
    throttle_classes = [IdentityRateThrottle, RegisterThrottle]

    def post(self, request):
        serializer = s.RegisterSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = services.register_customer(**serializer.validated_data, ip=get_client_ip(request))
        return Response(p.user_dto(user), status=201)


class MeView(APIView):
    authentication_classes = [BankSessionAuthentication]
    permission_classes = [IsAuthenticated]

    def get(self, request):
        return Response(p.user_dto(request.user))


class LogoutView(APIView):
    authentication_classes = [BankSessionAuthentication]
    permission_classes = [IsAuthenticated]

    def post(self, request):
        auth_service.logout(request.auth, _actor(request))
        return Response(status=204)


class SystemStatusView(APIView):
    """GET /api/system/status — client et admin (bandeau « Moteur IA indisponible »)."""

    authentication_classes = [BankSessionAuthentication]
    permission_classes = [IsAuthenticated]

    def get(self, request):
        ai = services.ai_health()
        return Response({"bank": "OK", "ai_engine": {k: ai[k] for k in ("available", "latency_ms", "last_checked")}})


# --------------------------------------------------------------------------- #
# Espace client
# --------------------------------------------------------------------------- #
class AccountListView(ClientView):
    def get(self, request):
        return Response([p.account_dto(a) for a in Account.objects.filter(customer=self.customer).order_by("created_at")])


class TransactionListView(ClientView):
    """Virements et paiements émis + crédits reçus (exécutés uniquement)."""

    def get(self, request):
        params = _query(s.TransactionQuerySerializer, request)
        qs = p.transaction_queryset().filter(
            Q(source_account__customer=self.customer)
            | Q(destination_account__customer=self.customer, status=TransactionStatus.COMPLETED)
        )
        return Response(_page(_filter_transactions(qs, params), params, self.customer))


class TransactionRecoveryView(ClientView):
    """Read-only reconciliation scoped to the authenticated initiator."""
    def get(self, request):
        key = request.headers.get("Idempotency-Key", "")
        if not IDEMPOTENCY_KEY.fullmatch(key):
            raise BusinessRuleError("Invalid idempotency key", code="IDEMPOTENCY_KEY_REQUIRED")
        tx = p.transaction_queryset().filter(initiated_by=request.user, idempotency_key=key).first()
        if tx is None:  # JSON `null` explicite (Response(None) rendrait un corps vide sans Content-Type)
            return JsonResponse(None, safe=False)
        return Response(p.present_transaction(tx, self.customer))


class _DebitView(ClientView):
    throttle_classes = [IdentityRateThrottle, TransferThrottle]  # OWASP API6 : flux sensible

    def idempotency_key(self) -> str:
        key = self.request.headers.get("Idempotency-Key", "")
        if not IDEMPOTENCY_KEY.match(key):
            raise BusinessRuleError(
                "En-tête Idempotency-Key requis (8-64 caractères [A-Za-z0-9-_:.])", code="IDEMPOTENCY_KEY_REQUIRED"
            )
        return key

    def run(self, **kwargs) -> Response:
        request = self.request
        tx, created = transaction_service.initiate_transfer(transaction_service.TransferRequest(
            user=request.user, idempotency_key=self.idempotency_key(), client_ip=get_client_ip(request),
            device_id=_device_id(request), channel="WEB", **kwargs,
        ))
        # 200 dans tous les cas (y compris PENDING_ANALYSIS quand l'IA est indisponible) : contrat frontend
        headers = {} if created else {"Idempotent-Replayed": "true"}
        return Response(p.present_transaction(tx, self.customer), status=200, headers=headers)


class TransferView(_DebitView):
    """POST /api/client/transfers — destination = bénéficiaire enregistré du client."""

    def post(self, request):
        serializer = s.TransferSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        beneficiary = Beneficiary.objects.select_related("account").filter(
            pk=data["beneficiary_id"], customer=self.customer, status=BeneficiaryStatus.ACTIVE
        ).first()
        if beneficiary is None:
            raise NotFoundError("Bénéficiaire introuvable")
        return self.run(
            source_account_id=data["account_id"], destination_account_number=beneficiary.account.account_number,
            amount=data["amount"], currency=data["currency"], description=data.get("description") or "",
            type=TransactionType.TRANSFER,
        )


class PaymentView(_DebitView):
    """POST /api/client/payments — paiement vers un commerçant référencé (compte réel)."""

    def post(self, request):
        from apps.accounts.models import Merchant

        serializer = s.PaymentSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        name = data["merchant"].strip()
        merchant = Merchant.objects.select_related("account").filter(
            Q(name__iexact=name) | Q(code__iexact=name), is_active=True
        ).first()
        if merchant is None:
            raise NotFoundError("Commerçant non référencé chez RawSecure")
        reference = (data.get("reference") or "").strip()
        description = f"Paiement {merchant.name}" + (f" · réf. {reference}" if reference else "")
        return self.run(
            source_account_id=data["account_id"], destination_account_number=merchant.account.account_number,
            amount=data["amount"], currency=data["currency"], description=description[:140],
            type=TransactionType.PAYMENT,
        )


class BeneficiaryListView(ClientView):
    def get_throttles(self):
        if self.request.method == "POST":
            return [IdentityRateThrottle(), TransferThrottle()]
        return super().get_throttles()

    def get(self, request):
        rows = Beneficiary.objects.filter(customer=self.customer).select_related("account__customer")
        return Response([p.beneficiary_dto(b) for b in rows])

    def post(self, request):
        serializer = s.BeneficiaryCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        beneficiary = services.add_beneficiary(
            customer=self.customer, user=request.user, ip=get_client_ip(request), **serializer.validated_data
        )
        return Response(p.beneficiary_dto(beneficiary), status=201)


class NotificationListView(ClientView):
    def get(self, request):
        rows = Notification.objects.filter(customer=self.customer, recipient_type=NotificationRecipient.CLIENT)[:50]
        return Response([p.notification_dto(n) for n in rows])


class NotificationReadView(ClientView):
    def post(self, request, notification_id):
        updated = Notification.objects.filter(
            pk=notification_id, customer=self.customer, recipient_type=NotificationRecipient.CLIENT
        ).update(is_read=True)
        if not updated:
            raise NotFoundError("Notification introuvable")
        return Response({"status": "ok"})


class NotificationReadAllView(ClientView):
    def post(self, request):
        count = Notification.objects.filter(
            customer=self.customer, recipient_type=NotificationRecipient.CLIENT, is_read=False
        ).update(is_read=True)
        return Response({"status": "ok", "updated": count})


class SessionListView(ClientView):
    def get(self, request):
        rows = request.user.bank_sessions.order_by("-created_at")[:20]
        return Response([p.session_dto(x, request.auth.pk) for x in rows])


class SessionRevokeView(ClientView):
    """Le client ne peut révoquer QUE ses propres sessions (OWASP API1)."""

    def post(self, request, session_id):
        session = request.user.bank_sessions.filter(pk=session_id).first()
        if session is None:
            raise NotFoundError("Session introuvable")
        session_service.revoke_session(session.pk, reason="Révoquée par le client", actor=_actor(request))
        return Response({"status": "ok"})


class VerificationListView(ClientView):
    def get(self, request):
        verification_service.expire_overdue(self.customer)
        rows = Verification.objects.filter(customer=self.customer).order_by("-created_at")[:50]
        return Response(p.present_verifications(rows, self.customer))


class VerificationRespondView(ClientView):
    """Réponse du client avec ré-authentification par mot de passe (mauvais mot de passe => 422, jamais 401)."""

    throttle_classes = [IdentityRateThrottle, VerificationThrottle]

    def post(self, request, verification_id):
        serializer = s.VerificationAnswerSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        verification = verification_service.respond(
            verification_id, user=request.user, ip=get_client_ip(request), password=data["password"],
            decision=verification_service.CONFIRM if data["response"] == "CONFIRMED" else verification_service.DENY,
        )
        verification.refresh_from_db()
        return Response(p.present_verifications([verification], self.customer)[0])


# --------------------------------------------------------------------------- #
# Back-office
# --------------------------------------------------------------------------- #
class StatsView(AdminView):
    def get(self, request):
        return Response(services.dashboard_stats())


class ChartsView(AdminView):
    def get(self, request):
        return Response(services.dashboard_charts(_query(s.DaysQuerySerializer, request)["days"]))


class AIHealthView(AdminView):
    def get(self, request):
        return Response(services.ai_health())


class AdminTransactionListView(AdminView):
    def get(self, request):
        params = _query(s.TransactionQuerySerializer, request)
        return Response(_page(_filter_transactions(p.transaction_queryset(), params), params, None))


def _transaction_by_ref(reference: str) -> Transaction:
    tx = Transaction.objects.filter(reference=reference).first()
    if tx is None:
        raise NotFoundError("Transaction introuvable")
    return tx


class InterveneView(AdminView):
    """POST /api/admin/transactions/{id}/intervene — intervention humaine (IA en panne, suspension)."""

    PERMS = {
        "APPROVE": "transactions.approve_transaction",
        "REJECT": "transactions.approve_transaction",
        "RETRY_ANALYSIS": "transactions.retry_transaction_analysis",
    }

    def post(self, request, reference):
        serializer = s.InterventionSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        decision, reason = serializer.validated_data["decision"], serializer.validated_data["reason"]
        self.require_perm(self.PERMS[decision])
        tx = _transaction_by_ref(reference)
        if tx.status not in (TransactionStatus.PENDING_ANALYSIS, TransactionStatus.SUSPENDED):
            raise ConflictError(
                f"Intervention impossible : transaction {p.web_tx_status(tx.status)}", code="INVALID_TRANSITION"
            )
        if decision == "APPROVE":
            transaction_service.admin_approve(tx.pk, admin_actor=_actor(request), note=reason)
        elif decision == "REJECT":
            transaction_service.reject_transaction(tx.pk, reason=reason, actor=_actor(request), allow_noop=False)
        else:
            transaction_service.retry_analysis(tx.pk)
        return Response(p.present_transaction(tx))


class AdminIncidentListView(AdminView):
    def get(self, request):
        params = _query(s.IncidentQuerySerializer, request)
        qs = p.incident_queryset().order_by("-created_at")
        if status := params.get("status"):
            qs = qs.filter(status__in=p.INCIDENT_STATUS_FILTER[status])
        return Response(p.present_incidents(qs[:200]))


def _incident_by_ref(reference: str) -> Incident:
    incident = p.incident_queryset().filter(reference=reference).first()
    if incident is None:
        raise NotFoundError("Incident introuvable")
    return incident


class AdminIncidentDetailView(AdminView):
    def get(self, request, reference):
        incident = _incident_by_ref(reference)
        related = services.incident_related(incident)
        tx = incident.transaction
        tx_dto = p.present_transaction(tx) if tx else None
        return Response({
            "incident": p.incident_dto(incident),
            "events": [p.event_dto(e) for e in related["events"]],
            "decisions": p.present_decisions(related["analyses"]),
            "actions": [p.action_dto(a) for a in related["actions"]],
            "verifications": [{"id": str(v.pk), "status": v.status, "created_at": v.created_at.isoformat(),
                               "responded_at": v.responded_at.isoformat() if v.responded_at else None}
                              for v in related["verifications"]],
            "transaction": {k: tx_dto[k] for k in ("id", "amount", "currency", "status", "counterparty", "holder_name")}
            if tx_dto else None,
        })


class AdminIncidentResolveView(AdminView):
    def post(self, request, reference):
        self.require_perm("security.manage_incident")
        incident = _incident_by_ref(reference)
        if incident.status not in (IncidentStatus.RESOLVED, IncidentStatus.FALSE_POSITIVE):
            previous = incident.status
            incident.status, incident.resolved_at = IncidentStatus.RESOLVED, timezone.now()
            incident.save(update_fields=["status", "resolved_at", "updated_at"])
            audit_service.record(
                "INCIDENT_STATUS_CHANGED", actor=_actor(request), target_type="INCIDENT", target_id=incident.reference,
                details={"from": previous, "to": incident.status},
            )
        return Response(p.incident_dto(incident))


class AdminActionListView(AdminView):
    def get(self, request):
        limit = _query(s.LimitQuerySerializer, request).get("limit") or 100
        return Response([p.action_dto(a) for a in AgentAction.objects.order_by("-created_at")[:limit]])


class AdminFeedView(AdminView):
    def get(self, request):
        limit = min(_query(s.LimitQuerySerializer, request).get("limit") or 30, 100)
        analyses = (AIAnalysis.objects.filter(succeeded=True).select_related("transaction", "security_event")
                    .order_by("-created_at")[:limit])
        return Response(p.present_decisions(analyses))


class AgentMonitorView(AdminView):
    def get(self, request):
        from .agent_monitor import snapshot
        return Response(snapshot())
