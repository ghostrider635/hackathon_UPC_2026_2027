from decimal import Decimal

from rest_framework import serializers

from apps.core.serializers import StrictInputSerializer

from apps.core.enums import Channel, VerificationStatus

from .models import LedgerEntry, Transaction


class TransferCreateSerializer(StrictInputSerializer):
    source_account_id = serializers.UUIDField()
    destination_account_number = serializers.RegexField(r"^[A-Z0-9\-]{6,34}$", max_length=34)
    amount = serializers.DecimalField(max_digits=18, decimal_places=2, min_value=Decimal("0.01"))
    currency = serializers.RegexField(r"^[A-Z]{3}$", required=False)
    description = serializers.RegexField(
        r"^[^\x00-\x1f\x7f<>]*$", max_length=140, required=False, allow_blank=True, default="",
        error_messages={"invalid": "Caractères de contrôle ou balises interdits"},
    )
    channel = serializers.ChoiceField(choices=Channel.choices, required=False, default=Channel.WEB)


class ClientTransactionSerializer(serializers.ModelSerializer):
    """Vue client : pas de score de risque ni de détails d'analyse."""

    direction = serializers.SerializerMethodField()
    source_account = serializers.CharField(source="source_account.masked_number")
    destination_account = serializers.CharField(source="destination_account.masked_number")
    pending_verification_id = serializers.SerializerMethodField()

    class Meta:
        model = Transaction
        fields = [
            "id", "reference", "direction", "amount", "currency", "description", "channel", "status", "failure_reason",
            "source_account", "destination_account", "pending_verification_id", "created_at", "executed_at",
        ]

    def get_direction(self, obj) -> str:
        customer = self.context.get("customer")
        return "OUT" if customer is None or obj.source_account.customer_id == customer.pk else "IN"

    def get_pending_verification_id(self, obj):
        verification = obj.verifications.filter(status=VerificationStatus.PENDING).first()
        return str(verification.pk) if verification else None


class AdminTransactionSerializer(serializers.ModelSerializer):
    source_account_number = serializers.CharField(source="source_account.account_number")
    destination_account_number = serializers.CharField(source="destination_account.account_number")
    customer_ref = serializers.CharField(source="source_account.customer.customer_ref")

    class Meta:
        model = Transaction
        fields = [
            "id", "reference", "customer_ref", "source_account_number", "destination_account_number", "amount",
            "currency", "description", "channel", "status", "failure_reason", "ai_decision", "risk_score",
            "risk_level", "ai_analysis_id", "decision_reasons", "analysis_attempts", "last_analysis_error",
            "client_ip", "device_id", "created_at", "updated_at", "executed_at",
        ]


class LedgerEntrySerializer(serializers.ModelSerializer):
    class Meta:
        model = LedgerEntry
        fields = ["id", "transaction", "account", "direction", "amount", "balance_after", "created_at"]
