from rest_framework import serializers

from apps.core.enums import ActionType, TargetType

from .models import AgentAction


class ActionExecuteSerializer(serializers.Serializer):
    action_id = serializers.RegexField(r"^[A-Za-z0-9\-_:.]{8,64}$")
    action_type = serializers.ChoiceField(choices=ActionType.choices)
    target_type = serializers.ChoiceField(choices=TargetType.choices)
    target_id = serializers.CharField(max_length=64)
    reason = serializers.CharField(max_length=500)
    incident_id = serializers.CharField(max_length=64, required=False, allow_blank=True, default="")
    parameters = serializers.DictField(required=False, default=dict)
    requested_by = serializers.CharField(max_length=64, required=False, default="ai-engine")


class AgentActionSerializer(serializers.ModelSerializer):
    target = serializers.SerializerMethodField()
    error = serializers.SerializerMethodField()
    incident_id = serializers.CharField(source="incident_ref")

    class Meta:
        model = AgentAction
        fields = ["action_id", "action_type", "target", "incident_id", "status", "verified", "result_state",
                  "error", "reason", "parameters", "requested_by", "created_at", "completed_at"]

    def get_target(self, obj) -> dict:
        return {"type": obj.target_type, "id": obj.target_id}

    def get_error(self, obj):
        return {"code": obj.error_code, "message": obj.error_message} if obj.error_code else None
