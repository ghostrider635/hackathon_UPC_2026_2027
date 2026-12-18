import uuid
from decimal import Decimal

from django.conf import settings
from django.db import models
from django.db.models import Q
from django.utils import timezone

from apps.core.enums import AccountStatus, BeneficiaryStatus, SessionStatus
from apps.core.utils import mask_account_number

MONEY = {"max_digits": 18, "decimal_places": 2}


class Customer(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="customer")
    customer_ref = models.CharField(max_length=32, unique=True)
    full_name = models.CharField(max_length=150)
    phone = models.CharField(max_length=32, blank=True)
    country = models.CharField(max_length=64, blank=True)
    city = models.CharField(max_length=64, blank=True)
    failed_login_count = models.PositiveIntegerField(default=0)
    locked_until = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "customers"

    def is_locked(self, now=None) -> bool:
        return bool(self.locked_until and self.locked_until > (now or timezone.now()))

    def __str__(self) -> str:
        return f"{self.customer_ref} — {self.full_name}"


class Account(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    customer = models.ForeignKey(Customer, on_delete=models.PROTECT, related_name="accounts")
    account_number = models.CharField(max_length=34, unique=True)
    label = models.CharField(max_length=64, default="Compte courant")
    currency = models.CharField(max_length=3)
    balance = models.DecimalField(**MONEY, default=Decimal("0.00"))
    status = models.CharField(max_length=16, choices=AccountStatus.choices, default=AccountStatus.ACTIVE, db_index=True)
    status_reason = models.CharField(max_length=255, blank=True)
    daily_transfer_limit = models.DecimalField(**MONEY, default=Decimal("10000.00"))
    is_monitored = models.BooleanField(default=False)
    monitoring_until = models.DateTimeField(null=True, blank=True)
    monitoring_reason = models.CharField(max_length=255, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "accounts"
        constraints = [
            models.CheckConstraint(condition=Q(balance__gte=0), name="accounts_balance_non_negative"),
            models.CheckConstraint(condition=Q(daily_transfer_limit__gte=0), name="accounts_limit_non_negative"),
            models.CheckConstraint(condition=Q(status__in=AccountStatus.values), name="accounts_status_valid"),
        ]
        permissions = [("change_account_status", "Modifier le statut d'un compte (ACTIVE/RESTRICTED/BLOCKED)")]

    @property
    def masked_number(self) -> str:
        return mask_account_number(self.account_number)

    def monitoring_active(self, now=None) -> bool:
        return self.is_monitored and (self.monitoring_until is None or self.monitoring_until > (now or timezone.now()))

    def __str__(self) -> str:
        return f"{self.masked_number} ({self.currency}, {self.status})"


class Beneficiary(models.Model):
    """Bénéficiaire enregistré par un client : seule destination possible d'un virement depuis le frontend."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    customer = models.ForeignKey(Customer, on_delete=models.CASCADE, related_name="beneficiaries")
    account = models.ForeignKey(Account, on_delete=models.PROTECT, related_name="+")
    alias = models.CharField(max_length=64)
    status = models.CharField(max_length=8, choices=BeneficiaryStatus.choices, default=BeneficiaryStatus.ACTIVE)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "beneficiaries"
        ordering = ["-created_at"]
        constraints = [models.UniqueConstraint(fields=["customer", "account"], name="beneficiaries_unique_per_customer")]

    def __str__(self) -> str:
        return f"{self.alias} → {self.account.masked_number}"


class Merchant(models.Model):
    """Commerçant / facturier référencé : destination des paiements (compte bancaire réel)."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    code = models.CharField(max_length=32, unique=True)
    name = models.CharField(max_length=120, unique=True)
    account = models.OneToOneField(Account, on_delete=models.PROTECT, related_name="merchant")
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "merchants"
        ordering = ["name"]

    def __str__(self) -> str:
        return self.name


class BankSession(models.Model):
    """Session applicative bancaire. Seul le hash SHA-256 du jeton est stocké."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="bank_sessions")
    token_hash = models.CharField(max_length=64, unique=True)
    status = models.CharField(max_length=16, choices=SessionStatus.choices, default=SessionStatus.ACTIVE, db_index=True)
    ip_address = models.GenericIPAddressField(null=True, blank=True)
    user_agent = models.CharField(max_length=255, blank=True)
    device_id = models.CharField(max_length=128, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    last_seen_at = models.DateTimeField(default=timezone.now)
    expires_at = models.DateTimeField()
    revoked_at = models.DateTimeField(null=True, blank=True)
    revoked_reason = models.CharField(max_length=255, blank=True)

    class Meta:
        db_table = "bank_sessions"
        indexes = [models.Index(fields=["user", "status"])]
        constraints = [
            models.CheckConstraint(condition=Q(status__in=SessionStatus.values), name="bank_sessions_status_valid"),
        ]
        permissions = [("revoke_bank_session", "Révoquer une session bancaire")]

    def __str__(self) -> str:
        return f"Session {self.id} ({self.status})"
