from rest_framework import serializers

from .models import Notification


class NotificationSerializer(serializers.ModelSerializer):
    class Meta:
        model = Notification
        fields = ["id", "recipient_type", "title", "message", "severity", "related_type", "related_id", "is_read", "created_at"]
