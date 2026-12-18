import re

from django.db.models import Q
from rest_framework import generics
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.models import Account
from apps.core.authentication import BankSessionAuthentication
from apps.core.enums import TransactionStatus
from apps.core.exceptions import BusinessRuleError, NotFoundError
from apps.core.permissions import IsBankClient
from apps.core.throttling import IdentityRateThrottle, TransferThrottle
from apps.core.utils import get_client_ip

from .models import Transaction
from .serializers import ClientTransactionSerializer, TransferCreateSerializer
from .services import transaction_service

IDEMPOTENCY_KEY = re.compile(r"^[A-Za-z0-9\-_:.]{8,64}$")
_PENDING = {TransactionStatus.PENDING_ANALYSIS, TransactionStatus.PENDING_VERIFICATION, TransactionStatus.SUSPENDED}


class ClientViewMixin:
    authentication_classes = [BankSessionAuthentication]
    permission_classes = [IsBankClient]

    def get_serializer_context(self):
        context = super().get_serializer_context()
        context["customer"] = self.request.user.customer
        return context


class TransferCreateView(APIView):
    """POST /api/client/transfers — en-tête `Idempotency-Key` obligatoire."""

    authentication_classes = [BankSessionAuthentication]
    permission_classes = [IsBankClient]
    throttle_classes = [IdentityRateThrottle, TransferThrottle]  # OWASP API6 : flux sensible

    def post(self, request):
        key = request.headers.get("Idempotency-Key", "")
        if not IDEMPOTENCY_KEY.match(key):
            raise BusinessRuleError(
                "En-tête Idempotency-Key requis (8-64 caractères [A-Za-z0-9-_:.])", code="IDEMPOTENCY_KEY_REQUIRED"
            )
        serializer = TransferCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        tx, created = transaction_service.initiate_transfer(
            transaction_service.TransferRequest(
                user=request.user,
                source_account_id=data["source_account_id"],
                destination_account_number=data["destination_account_number"],
                amount=data["amount"],
                currency=data.get("currency"),
                description=data.get("description", ""),
                channel=data.get("channel", "WEB"),
                idempotency_key=key,
                client_ip=get_client_ip(request),
                device_id=request.headers.get("X-Device-ID", "")[:128],
            )
        )
        tx.refresh_from_db()
        body = ClientTransactionSerializer(tx, context={"customer": request.user.customer}).data
        if not created:
            return Response(body, status=200, headers={"Idempotent-Replayed": "true"})
        return Response(body, status=202 if tx.status in _PENDING else 201)


class TransferDetailView(ClientViewMixin, generics.RetrieveAPIView):
    serializer_class = ClientTransactionSerializer
    lookup_url_kwarg = "transaction_id"

    def get_queryset(self):
        customer = self.request.user.customer
        return Transaction.objects.filter(
            Q(source_account__customer=customer) | Q(destination_account__customer=customer)
        ).select_related("source_account", "destination_account")


class TransferListView(ClientViewMixin, generics.ListAPIView):
    serializer_class = ClientTransactionSerializer

    def get_queryset(self):
        customer = self.request.user.customer
        qs = Transaction.objects.filter(
            Q(source_account__customer=customer) | Q(destination_account__customer=customer)
        ).select_related("source_account", "destination_account")
        if status := self.request.query_params.get("status"):
            qs = qs.filter(status=status)
        return qs


class AccountTransactionListView(ClientViewMixin, generics.ListAPIView):
    serializer_class = ClientTransactionSerializer

    def get_queryset(self):
        account = Account.objects.filter(pk=self.kwargs["account_id"], customer=self.request.user.customer).first()
        if account is None:
            raise NotFoundError("Compte introuvable")
        return Transaction.objects.filter(
            Q(source_account=account) | Q(destination_account=account)
        ).select_related("source_account", "destination_account")


class TransferCollectionView(TransferListView):
    """GET /api/client/transfers (liste) — POST /api/client/transfers (création)."""

    post = TransferCreateView.post

    def get_throttles(self):
        if self.request.method == "POST":
            return [IdentityRateThrottle(), TransferThrottle()]
        return super().get_throttles()
