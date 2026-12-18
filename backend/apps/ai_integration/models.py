import uuid

from django.core.serializers.json import DjangoJSONEncoder
from django.db import models

from apps.core.enums import AnalysisType, OutboundEventType, OutboundStatus


class AIAnalysis(models.Model):
    """Trace de chaque appel d'analyse (réussi ou non) : payload minimisé + réponse."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    analysis_type = models.CharField(max_length=8, choices=AnalysisType.choices)
    transaction = models.ForeignKey("transactions.Transaction", null=True, blank=True, on_delete=models.SET_NULL, related_name="ai_analyses")
    security_event = models.ForeignKey("security.SecurityEvent", null=True, blank=True, on_delete=models.SET_NULL, related_name="ai_analyses")
    external_analysis_id = models.CharField(max_length=64, blank=True)
    succeeded = models.BooleanField(default=False)
    decision = models.CharField(max_length=16, blank=True)
    risk_score = models.DecimalField(max_digits=5, decimal_places=2, null=True, blank=True)
    risk_level = models.CharField(max_length=16, blank=True)
    request_payload = models.JSONField(encoder=DjangoJSONEncoder)
    response_payload = models.JSONField(null=True, blank=True, encoder=DjangoJSONEncoder)
    error = models.CharField(max_length=500, blank=True)
    latency_ms = models.PositiveIntegerField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        db_table = "ai_analyses"
        ordering = ["-created_at"]


class OutboundEvent(models.Model):
    """Outbox : événements à livrer au moteur IA, rejoués tant qu'ils ne sont pas SENT."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    event_type = models.CharField(max_length=24, choices=OutboundEventType.choices, db_index=True)
    payload = models.JSONField(encoder=DjangoJSONEncoder)
    status = models.CharField(max_length=8, choices=OutboundStatus.choices, default=OutboundStatus.PENDING, db_index=True)
    attempts = models.PositiveIntegerField(default=0)
    last_error = models.CharField(max_length=500, blank=True)
    next_attempt_at = models.DateTimeField(null=True, blank=True, db_index=True)
    security_event = models.ForeignKey("security.SecurityEvent", null=True, blank=True, on_delete=models.SET_NULL)
    created_at = models.DateTimeField(auto_now_add=True)
    sent_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "outbound_events"
        ordering = ["created_at"]
        permissions = [("flush_outbox", "Forcer la livraison des événements vers l'IA")]
