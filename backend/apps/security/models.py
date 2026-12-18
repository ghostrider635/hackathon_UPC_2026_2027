import uuid

from django.conf import settings

from django.core.serializers.json import DjangoJSONEncoder
from django.db import models
from django.db.models import Q
from django.utils import timezone

from apps.core.enums import (
    IncidentStatus,
    IncidentType,
    Origin,
    RateLimitScope,
    RiskLevel,
    SecurityEventType,
    VerificationStatus,
)


class SecurityEvent(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    event_type = models.CharField(max_length=32, choices=SecurityEventType.choices, db_index=True)
    severity = models.CharField(max_length=16, choices=RiskLevel.choices, default=RiskLevel.LOW)
    source_ip = models.GenericIPAddressField(null=True, blank=True, db_index=True)
    user = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="security_events")
    session = models.ForeignKey("accounts.BankSession", null=True, blank=True, on_delete=models.SET_NULL)
    path = models.CharField(max_length=255, blank=True)
    details = models.JSONField(default=dict, encoder=DjangoJSONEncoder)  # déjà expurgé
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        db_table = "security_events"
        ordering = ["-created_at"]


class Incident(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    reference = models.CharField(max_length=32, unique=True)
    incident_type = models.CharField(max_length=16, choices=IncidentType.choices)
    status = models.CharField(max_length=16, choices=IncidentStatus.choices, default=IncidentStatus.OPEN, db_index=True)
    risk_level = models.CharField(max_length=16, choices=RiskLevel.choices)
    origin = models.CharField(max_length=8, choices=Origin.choices)
    title = models.CharField(max_length=200)
    description = models.TextField(blank=True)
    ai_analysis_id = models.CharField(max_length=64, blank=True)
    transaction = models.ForeignKey("transactions.Transaction", null=True, blank=True, on_delete=models.SET_NULL, related_name="incidents")
    customer = models.ForeignKey("accounts.Customer", null=True, blank=True, on_delete=models.SET_NULL, related_name="incidents")
    security_event = models.ForeignKey(SecurityEvent, null=True, blank=True, on_delete=models.SET_NULL)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    resolved_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "incidents"
        ordering = ["-created_at"]
        constraints = [
            models.CheckConstraint(condition=Q(status__in=IncidentStatus.values), name="incidents_status_valid"),
        ]
        permissions = [("manage_incident", "Changer le statut d'un incident")]


class RateLimitRule(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    scope = models.CharField(max_length=16, choices=RateLimitScope.choices)
    value = models.CharField(max_length=64)
    reason = models.CharField(max_length=500)
    source_action_id = models.CharField(max_length=64, blank=True)
    expires_at = models.DateTimeField()
    revoked_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "rate_limit_rules"
        indexes = [models.Index(fields=["scope", "value", "expires_at"])]

    def is_active(self, now=None) -> bool:
        return self.revoked_at is None and self.expires_at > (now or timezone.now())


class Verification(models.Model):
    """Demande de confirmation client (OTP). Seul le HMAC du code est stocké."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    customer = models.ForeignKey("accounts.Customer", on_delete=models.PROTECT, related_name="verifications")
    transaction = models.ForeignKey(
        "transactions.Transaction", null=True, blank=True, on_delete=models.PROTECT, related_name="verifications"
    )
    status = models.CharField(max_length=16, choices=VerificationStatus.choices, default=VerificationStatus.PENDING, db_index=True)
    reason = models.CharField(max_length=255)
    requested_by = models.CharField(max_length=8, choices=Origin.choices)
    code_hash = models.CharField(max_length=64)
    attempts = models.PositiveSmallIntegerField(default=0)
    max_attempts = models.PositiveSmallIntegerField(default=3)
    expires_at = models.DateTimeField()
    responded_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "verifications"
        ordering = ["-created_at"]
        constraints = [
            models.CheckConstraint(condition=Q(status__in=VerificationStatus.values), name="verifications_status_valid"),
        ]
