from rest_framework import serializers

from .models import LedgerEntry, Transaction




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
