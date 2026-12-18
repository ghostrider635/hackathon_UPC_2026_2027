from django.contrib import admin

from .models import AgentAction


@admin.register(AgentAction)
class AgentActionAdmin(admin.ModelAdmin):
    list_display = ("created_at", "action_id", "action_type", "target_type", "target_id", "status", "verified", "error_code")
    list_filter = ("action_type", "status", "verified")
    search_fields = ("action_id", "target_id", "incident_ref")

    def has_change_permission(self, request, obj=None):
        return False
