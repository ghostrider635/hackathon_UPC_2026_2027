"""API back-office (/api/admin/*) — jeton de session d'un utilisateur `is_staff`."""
from datetime import timedelta

from django.db.models import Count
from django.utils import timezone
from rest_framework import generics, serializers

from apps.core.serializers import StrictInputSerializer
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.models import Account
from apps.accounts.serializers import AccountStatusUpdateSerializer, AdminAccountSerializer, SessionSerializer
from apps.accounts.services import account_service, session_service
from apps.actions.models import AgentAction
from apps.actions.serializers import AgentActionSerializer
from apps.ai_integration.models import AIAnalysis, OutboundEvent
from apps.ai_integration.services import event_dispatcher
from apps.ai_integration.services.ai_client import AIUnavailableError, get_ai_client
from apps.audit.models import AuditLog
from apps.audit.services import audit_service
from apps.core.actors import Actor
from apps.core.authentication import BankSessionAuthentication
from apps.core.enums import INCIDENT_OPEN_STATUSES, IncidentStatus, NotificationRecipient, OutboundStatus
from apps.core.permissions import HasBankPermission, IsBankAdmin
from apps.core.throttling import AdminHeavyThrottle, IdentityRateThrottle
from apps.core.utils import get_client_ip
from apps.notifications.models import Notification
from apps.notifications.serializers import NotificationSerializer
from apps.security.models import Incident, RateLimitRule, SecurityEvent
from apps.security.serializers import (
    IncidentSerializer,
    IncidentStatusSerializer,
    RateLimitRuleSerializer,
    SecurityEventSerializer,
)
from apps.transactions.models import Transaction
from apps.transactions.serializers import AdminTransactionSerializer
from apps.transactions.services import transaction_service


class AdminMixin:
    authentication_classes = [BankSessionAuthentication]
    permission_classes = [IsBankAdmin]

    def actor(self) -> Actor:
        return Actor.from_user(self.request.user, get_client_ip(self.request))


class FilteredListView(AdminMixin, generics.ListAPIView):
    """Liste avec filtres simples ?champ=valeur sur `filter_fields`."""

    filter_fields: tuple[str, ...] = ()

    def get_queryset(self):
        """OWASP A10 — filtre validé : valeur hors énumération / mal formée => 400, jamais 500."""
        from django.core.exceptions import ValidationError as DjangoValidationError
        from rest_framework.exceptions import ValidationError

        qs = super().get_queryset()
        model = qs.model
        for name in self.filter_fields:
            value = self.request.query_params.get(name)
            if not value:
                continue
            field = model._meta.get_field(name)
            try:
                cleaned = field.to_python(value)
                if field.choices and cleaned not in {c[0] for c in field.choices}:
                    raise DjangoValidationError("choix invalide")
                if name.endswith("_ip"):
                    from django.core.validators import validate_ipv46_address

                    validate_ipv46_address(cleaned)
            except DjangoValidationError as exc:
                raise ValidationError({name: "Valeur de filtre invalide"}) from exc
            qs = qs.filter(**{name: cleaned})
        return qs


class ReasonSerializer(StrictInputSerializer):
    reason = serializers.CharField(max_length=255, required=False, allow_blank=True, default="")


# --------------------------------------------------------------------------- #
# Tableau de bord
# --------------------------------------------------------------------------- #
class DashboardView(AdminMixin, APIView):
    def get(self, request):
        since = timezone.now() - timedelta(hours=24)
        return Response(
            {
                "transactions_by_status": dict(
                    Transaction.objects.values_list("status").annotate(n=Count("id")).values_list("status", "n")
                ),
                "open_incidents": Incident.objects.filter(status__in=INCIDENT_OPEN_STATUSES).count(),
                "security_events_24h": dict(
                    SecurityEvent.objects.filter(created_at__gte=since)
                    .values_list("event_type").annotate(n=Count("id")).values_list("event_type", "n")
                ),
                "agent_actions_24h": dict(
                    AgentAction.objects.filter(created_at__gte=since)
                    .values_list("status").annotate(n=Count("id")).values_list("status", "n")
                ),
                "outbox_pending": OutboundEvent.objects.filter(status=OutboundStatus.PENDING).count(),
                "outbox_failed": OutboundEvent.objects.filter(status=OutboundStatus.FAILED).count(),
                "active_rate_limits": RateLimitRule.objects.filter(revoked_at__isnull=True, expires_at__gt=timezone.now()).count(),
            }
        )


class AIStatusView(AdminMixin, APIView):
    def get(self, request):
        try:
            health = get_ai_client().health()
            reachable = True
        except AIUnavailableError as exc:
            health, reachable = {"error": str(exc)}, False
        last = AIAnalysis.objects.first()
        return Response(
            {
                "reachable": reachable,
                "health": health,
                "pending_analysis_transactions": Transaction.objects.filter(status="PENDING_ANALYSIS").count(),
                "last_analysis": {"at": last.created_at, "succeeded": last.succeeded, "error": last.error} if last else None,
            }
        )


class OutboxFlushView(AdminMixin, APIView):
    permission_classes = [HasBankPermission("ai_integration.flush_outbox")]
    throttle_classes = [IdentityRateThrottle, AdminHeavyThrottle]

    def post(self, request):
        return Response(event_dispatcher.flush_pending())


# --------------------------------------------------------------------------- #
# Transactions
# --------------------------------------------------------------------------- #
class TransactionListView(FilteredListView):
    serializer_class = AdminTransactionSerializer
    queryset = Transaction.objects.select_related("source_account__customer", "destination_account")
    filter_fields = ("status", "risk_level", "ai_decision")


class TransactionDetailView(AdminMixin, generics.RetrieveAPIView):
    serializer_class = AdminTransactionSerializer
    queryset = Transaction.objects.select_related("source_account__customer", "destination_account")
    lookup_url_kwarg = "transaction_id"


class TransactionRetryAnalysisView(AdminMixin, APIView):
    permission_classes = [HasBankPermission("transactions.retry_transaction_analysis")]

    def post(self, request, transaction_id):
        tx = transaction_service.retry_analysis(transaction_id)
        return Response(AdminTransactionSerializer(tx).data)


class TransactionApproveView(AdminMixin, APIView):
    permission_classes = [HasBankPermission("transactions.approve_transaction")]

    def post(self, request, transaction_id):
        data = ReasonSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        tx = transaction_service.admin_approve(transaction_id, admin_actor=self.actor(), note=data.validated_data["reason"])
        tx.refresh_from_db()
        return Response(AdminTransactionSerializer(tx).data)


class TransactionRejectView(AdminMixin, APIView):
    permission_classes = [HasBankPermission("transactions.approve_transaction")]

    def post(self, request, transaction_id):
        data = ReasonSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        tx = transaction_service.reject_transaction(
            transaction_id, reason=data.validated_data["reason"] or "Rejet administrateur", actor=self.actor(), allow_noop=False
        )
        return Response(AdminTransactionSerializer(tx).data)


# --------------------------------------------------------------------------- #
# Comptes & sessions
# --------------------------------------------------------------------------- #
class AccountListView(FilteredListView):
    serializer_class = AdminAccountSerializer
    queryset = Account.objects.select_related("customer").order_by("account_number")
    filter_fields = ("status",)


class AccountStatusView(AdminMixin, APIView):
    permission_classes = [HasBankPermission("accounts.change_account_status")]

    def post(self, request, account_id):
        data = AccountStatusUpdateSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        account = account_service.set_status(
            account_id, data.validated_data["status"], reason=data.validated_data["reason"], actor=self.actor()
        )
        return Response(AdminAccountSerializer(account).data)


class SessionRevokeView(AdminMixin, APIView):
    permission_classes = [HasBankPermission("accounts.revoke_bank_session")]

    def post(self, request, session_id):
        data = ReasonSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        session = session_service.revoke_session(
            session_id, reason=data.validated_data["reason"] or "Révocation administrateur", actor=self.actor()
        )
        return Response(SessionSerializer(session).data)


# --------------------------------------------------------------------------- #
# Sécurité, IA, audit
# --------------------------------------------------------------------------- #
class IncidentListView(FilteredListView):
    serializer_class = IncidentSerializer
    queryset = Incident.objects.select_related("transaction", "customer")
    filter_fields = ("status", "incident_type", "risk_level")


class IncidentStatusView(AdminMixin, APIView):
    permission_classes = [HasBankPermission("security.manage_incident")]

    def patch(self, request, incident_id):
        data = IncidentStatusSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        incident = generics.get_object_or_404(Incident, pk=incident_id)
        previous = incident.status
        incident.status = data.validated_data["status"]
        if incident.status in (IncidentStatus.RESOLVED, IncidentStatus.FALSE_POSITIVE):
            incident.resolved_at = timezone.now()
        incident.save(update_fields=["status", "resolved_at", "updated_at"])
        audit_service.record(
            "INCIDENT_STATUS_CHANGED", actor=self.actor(), target_type="INCIDENT", target_id=incident.reference,
            details={"from": previous, "to": incident.status, "note": data.validated_data["note"]},
        )
        return Response(IncidentSerializer(incident).data)


class SecurityEventListView(FilteredListView):
    serializer_class = SecurityEventSerializer
    queryset = SecurityEvent.objects.all()
    filter_fields = ("event_type", "severity", "source_ip")


class RateLimitListView(FilteredListView):
    serializer_class = RateLimitRuleSerializer
    queryset = RateLimitRule.objects.order_by("-created_at")
    filter_fields = ("scope", "value")


class AgentActionListView(FilteredListView):
    serializer_class = AgentActionSerializer
    queryset = AgentAction.objects.all()
    filter_fields = ("status", "action_type", "target_type")


class AdminNotificationListView(FilteredListView):
    serializer_class = NotificationSerializer
    queryset = Notification.objects.filter(recipient_type=NotificationRecipient.ADMIN)
    filter_fields = ("severity", "is_read")


class AuditLogSerializer(serializers.ModelSerializer):
    class Meta:
        model = AuditLog
        fields = ["id", "event_id", "created_at", "action", "actor_type", "actor_id", "target_type", "target_id",
                  "request_id", "ip_address", "details", "prev_hash", "hash"]


class AuditLogListView(FilteredListView):
    serializer_class = AuditLogSerializer
    queryset = AuditLog.objects.order_by("-id")
    filter_fields = ("action", "actor_type", "target_type", "target_id")


class AuditVerifyView(AdminMixin, APIView):
    throttle_classes = [IdentityRateThrottle, AdminHeavyThrottle]

    def get(self, request):
        return Response(audit_service.verify_chain())


class IntegrityView(AdminMixin, APIView):
    """OWASP A08 — contrôle d'intégrité global : chaîne d'audit + réconciliation du grand livre."""

    throttle_classes = [IdentityRateThrottle, AdminHeavyThrottle]

    def get(self, request):
        from apps.transactions.services import integrity_service

        return Response(integrity_service.run_full_check(alert=False))
