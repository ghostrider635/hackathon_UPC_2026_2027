import uuid

from django.core.serializers.json import DjangoJSONEncoder
from django.db import models
from django.db.models import Q

from apps.core.enums import ActionStatus, ActionType, TargetType


class AgentAction(models.Model):
    """Action demandée par un agent IA. `action_id` = clé d'idempotence fournie par l'IA."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    action_id = models.CharField(max_length=64, unique=True)
    action_type = models.CharField(max_length=32, choices=ActionType.choices, db_index=True)
    target_type = models.CharField(max_length=16, choices=TargetType.choices)
    target_id = models.CharField(max_length=64)
    status = models.CharField(max_length=8, choices=ActionStatus.choices, default=ActionStatus.PENDING, db_index=True)
    verified = models.BooleanField(default=False)
    reason = models.CharField(max_length=500)
    incident_ref = models.CharField(max_length=64, blank=True)
    parameters = models.JSONField(default=dict, blank=True, encoder=DjangoJSONEncoder)
    requested_by = models.CharField(max_length=64, default="ai-engine")
    request_fingerprint = models.CharField(max_length=64)
    result_state = models.JSONField(default=dict, blank=True, encoder=DjangoJSONEncoder)
    error_code = models.CharField(max_length=64, blank=True)
    error_message = models.CharField(max_length=500, blank=True)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)
    completed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "agent_actions"
        ordering = ["-created_at"]
        constraints = [
            models.CheckConstraint(condition=Q(status__in=ActionStatus.values), name="agent_actions_status_valid"),
        ]

    def __str__(self) -> str:
        return f"{self.action_type} {self.target_type}:{self.target_id} ({self.status})"
