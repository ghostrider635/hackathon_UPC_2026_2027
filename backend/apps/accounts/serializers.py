from rest_framework import serializers

from apps.core.serializers import StrictInputSerializer

from apps.core.enums import AccountStatus

from .models import Account, BankSession


class LoginSerializer(StrictInputSerializer):
    username = serializers.RegexField(r"^[\w.@+-]{1,150}$")
    password = serializers.CharField(max_length=128, write_only=True, trim_whitespace=False)
    device_id = serializers.RegexField(r"^[A-Za-z0-9\-_.:]{0,128}$", required=False, allow_blank=True, default="")


class AccountSerializer(serializers.ModelSerializer):
    class Meta:
        model = Account
        fields = ["id", "account_number", "label", "currency", "balance", "status", "daily_transfer_limit", "created_at"]


class AdminAccountSerializer(serializers.ModelSerializer):
    customer_ref = serializers.CharField(source="customer.customer_ref", read_only=True)

    class Meta:
        model = Account
        fields = [
            "id", "customer_ref", "account_number", "label", "currency", "balance", "status", "status_reason",
            "daily_transfer_limit", "is_monitored", "monitoring_until", "monitoring_reason", "created_at", "updated_at",
        ]


class SessionSerializer(serializers.ModelSerializer):
    class Meta:
        model = BankSession
        fields = ["id", "status", "ip_address", "user_agent", "device_id", "created_at", "last_seen_at", "expires_at",
                  "revoked_at", "revoked_reason"]


class AccountStatusUpdateSerializer(StrictInputSerializer):
    status = serializers.ChoiceField(choices=AccountStatus.choices)
    reason = serializers.CharField(max_length=255)
