from rest_framework import serializers

from apps.core.serializers import StrictInputSerializer

from apps.core.enums import IncidentType, RiskLevel

from .models import Incident, RateLimitRule, SecurityEvent


class IncidentSerializer(serializers.ModelSerializer):
    transaction_reference = serializers.CharField(source="transaction.reference", default=None)
    customer_ref = serializers.CharField(source="customer.customer_ref", default=None)

    class Meta:
        model = Incident
        fields = ["id", "reference", "incident_type", "status", "risk_level", "origin", "title", "description",
                  "ai_analysis_id", "transaction", "transaction_reference", "customer", "customer_ref",
                  "security_event", "created_at", "updated_at", "resolved_at"]


class IncidentCreateSerializer(StrictInputSerializer):
    """Création d'incident par le moteur IA (POST /api/incidents)."""

    incident_type = serializers.ChoiceField(choices=IncidentType.choices)
    risk_level = serializers.ChoiceField(choices=RiskLevel.choices)
    title = serializers.RegexField(r"^[^\x00-\x1f\x7f]+$", max_length=200)
    description = serializers.CharField(required=False, allow_blank=True, default="", max_length=5000)
    ai_analysis_id = serializers.CharField(required=False, allow_blank=True, default="", max_length=64)
    transaction_id = serializers.UUIDField(required=False)
    customer_id = serializers.UUIDField(required=False)
    security_event_id = serializers.UUIDField(required=False)



class SecurityEventSerializer(serializers.ModelSerializer):
    class Meta:
        model = SecurityEvent
        fields = ["id", "event_type", "severity", "source_ip", "user", "session", "path", "details", "created_at"]


class RateLimitRuleSerializer(serializers.ModelSerializer):
    class Meta:
        model = RateLimitRule
        fields = ["id", "scope", "value", "reason", "source_action_id", "expires_at", "revoked_at", "created_at"]
