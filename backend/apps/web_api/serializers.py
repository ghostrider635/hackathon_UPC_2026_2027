"""Entrées du frontend : listes blanches strictes (champ inconnu => 400, OWASP API3)."""
from decimal import Decimal

from rest_framework import serializers

from apps.core.serializers import StrictInputSerializer

NO_MARKUP = r"^[^\x00-\x1f\x7f<>]*$"
_MARKUP_ERROR = {"invalid": "Caractères de contrôle ou balises interdits"}
CURRENCIES = ("USD", "CDF")


def _amount():
    return serializers.DecimalField(max_digits=18, decimal_places=2, min_value=Decimal("0.01"))


class RegisterSerializer(StrictInputSerializer):
    full_name = serializers.RegexField(
        r"^[A-Za-zÀ-ÖØ-öø-ÿ][A-Za-zÀ-ÖØ-öø-ÿ' .\-]{1,148}$", max_length=150,
        error_messages={"invalid": "Nom invalide (lettres, espaces, apostrophes et tirets)"},
    )
    email = serializers.EmailField(max_length=150)
    username = serializers.RegexField(
        r"^[A-Za-z0-9._@-]{3,80}$", error_messages={"invalid": "Caractères autorisés : lettres, chiffres, . _ @ -"}
    )
    password = serializers.CharField(min_length=8, max_length=128, write_only=True, trim_whitespace=False)

    def validate_email(self, value: str) -> str:
        return value.lower()


class BeneficiaryCreateSerializer(StrictInputSerializer):
    account_number = serializers.RegexField(r"^[A-Za-z0-9\-]{6,34}$", max_length=34)
    alias = serializers.RegexField(NO_MARKUP, min_length=2, max_length=64, error_messages=_MARKUP_ERROR)


class TransferSerializer(StrictInputSerializer):
    account_id = serializers.UUIDField()
    beneficiary_id = serializers.UUIDField()
    amount = _amount()
    currency = serializers.ChoiceField(choices=CURRENCIES)
    description = serializers.RegexField(
        NO_MARKUP, max_length=140, required=False, allow_null=True, allow_blank=True, error_messages=_MARKUP_ERROR
    )


class PaymentSerializer(StrictInputSerializer):
    account_id = serializers.UUIDField()
    merchant = serializers.RegexField(NO_MARKUP, min_length=2, max_length=120, error_messages=_MARKUP_ERROR)
    reference = serializers.RegexField(
        r"^[A-Za-z0-9 ._/\-]{0,40}$", required=False, allow_null=True, allow_blank=True,
        error_messages={"invalid": "Référence invalide"},
    )
    amount = _amount()
    currency = serializers.ChoiceField(choices=CURRENCIES)


class VerificationAnswerSerializer(StrictInputSerializer):
    response = serializers.ChoiceField(choices=("CONFIRMED", "DENIED"))
    password = serializers.CharField(max_length=128, write_only=True, trim_whitespace=False)


class InterventionSerializer(StrictInputSerializer):
    decision = serializers.ChoiceField(choices=("APPROVE", "REJECT", "RETRY_ANALYSIS"))
    reason = serializers.RegexField(NO_MARKUP, min_length=3, max_length=255, error_messages=_MARKUP_ERROR)


class DemoAvailabilitySerializer(StrictInputSerializer):
    available = serializers.BooleanField()


class TransactionQuerySerializer(serializers.Serializer):
    """Paramètres de liste : valeurs bornées, filtre inconnu => 400 (jamais 500)."""

    page = serializers.IntegerField(min_value=1, default=1)
    page_size = serializers.IntegerField(min_value=1, max_value=100, default=10)
    status = serializers.ChoiceField(
        choices=("PENDING_ANALYSIS", "APPROVED", "EXECUTED", "SUSPENDED", "REJECTED", "PENDING_VERIFICATION"),
        required=False,
    )
    type = serializers.ChoiceField(choices=("TRANSFER", "PAYMENT"), required=False)
    search = serializers.RegexField(NO_MARKUP, max_length=64, required=False, allow_blank=True,
                                    error_messages=_MARKUP_ERROR)


class LimitQuerySerializer(serializers.Serializer):
    limit = serializers.IntegerField(min_value=1, max_value=500, required=False)


class DaysQuerySerializer(serializers.Serializer):
    days = serializers.IntegerField(min_value=1, max_value=90, default=14)


class IncidentQuerySerializer(serializers.Serializer):
    status = serializers.ChoiceField(
        choices=("OPEN", "INVESTIGATING", "CONTAINED", "RESOLVED", "ESCALATED"), required=False
    )
