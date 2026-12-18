import uuid

from django.conf import settings
from django.core.serializers.json import DjangoJSONEncoder
from django.db import models
from django.db.models import Q

from apps.accounts.models import MONEY
from apps.core.enums import AIDecision, Channel, LedgerDirection, RiskLevel, TransactionStatus, TransactionType


class Transaction(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    reference = models.CharField(max_length=32, unique=True)
    idempotency_key = models.CharField(max_length=64)
    request_fingerprint = models.CharField(max_length=64)
    initiated_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="transactions")
    type = models.CharField(max_length=16, choices=TransactionType.choices, default=TransactionType.TRANSFER)
    source_account = models.ForeignKey("accounts.Account", on_delete=models.PROTECT, related_name="outgoing_transactions")
    destination_account = models.ForeignKey("accounts.Account", on_delete=models.PROTECT, related_name="incoming_transactions")
    amount = models.DecimalField(**MONEY)
    currency = models.CharField(max_length=3)
    description = models.CharField(max_length=140, blank=True)
    channel = models.CharField(max_length=8, choices=Channel.choices, default=Channel.WEB)
    status = models.CharField(max_length=24, choices=TransactionStatus.choices, db_index=True)
    failure_reason = models.CharField(max_length=255, blank=True)

    # Résultat de l'analyse IA (informatif : ne contourne jamais les contrôles locaux)
    ai_decision = models.CharField(max_length=8, choices=AIDecision.choices, blank=True)
    risk_score = models.DecimalField(max_digits=5, decimal_places=2, null=True, blank=True)
    risk_level = models.CharField(max_length=16, choices=RiskLevel.choices, blank=True)
    ai_analysis_id = models.CharField(max_length=64, blank=True)
    decision_reasons = models.JSONField(default=list, blank=True, encoder=DjangoJSONEncoder)
    analysis_attempts = models.PositiveIntegerField(default=0)
    last_analysis_error = models.CharField(max_length=255, blank=True)

    client_ip = models.GenericIPAddressField(null=True, blank=True)
    device_id = models.CharField(max_length=128, blank=True)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)
    updated_at = models.DateTimeField(auto_now=True)
    executed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "transactions"
        ordering = ["-created_at"]
        constraints = [
            models.UniqueConstraint(fields=["initiated_by", "idempotency_key"], name="transactions_idempotency_unique"),
            models.CheckConstraint(condition=Q(amount__gt=0), name="transactions_amount_positive"),
            models.CheckConstraint(condition=~Q(source_account=models.F("destination_account")), name="transactions_distinct_accounts"),
            models.CheckConstraint(condition=Q(status__in=TransactionStatus.values), name="transactions_status_valid"),
        ]
        indexes = [models.Index(fields=["source_account", "created_at"]), models.Index(fields=["status", "created_at"])]
        permissions = [
            ("approve_transaction", "Approuver ou rejeter un virement en attente"),
            ("retry_transaction_analysis", "Relancer l'analyse IA d'un virement"),
        ]

    def __str__(self) -> str:
        return f"{self.reference} {self.amount} {self.currency} ({self.status})"


class LedgerEntry(models.Model):
    """Écriture comptable en partie double, append-only."""

    id = models.BigAutoField(primary_key=True)
    transaction = models.ForeignKey(Transaction, on_delete=models.PROTECT, related_name="ledger_entries")
    account = models.ForeignKey("accounts.Account", on_delete=models.PROTECT, related_name="ledger_entries")
    direction = models.CharField(max_length=6, choices=LedgerDirection.choices)
    amount = models.DecimalField(**MONEY)
    balance_after = models.DecimalField(**MONEY)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "ledger_entries"
        ordering = ["id"]
        constraints = [
            models.CheckConstraint(condition=Q(amount__gt=0), name="ledger_amount_positive"),
            models.UniqueConstraint(fields=["transaction", "direction"], name="ledger_one_entry_per_direction"),
        ]
