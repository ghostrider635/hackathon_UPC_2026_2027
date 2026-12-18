from django.contrib import admin

from .models import Incident, RateLimitRule, SecurityEvent, Verification


@admin.register(SecurityEvent)
class SecurityEventAdmin(admin.ModelAdmin):
    list_display = ("created_at", "event_type", "severity", "source_ip", "user", "path")
    list_filter = ("event_type", "severity")


@admin.register(Incident)
class IncidentAdmin(admin.ModelAdmin):
    list_display = ("reference", "created_at", "incident_type", "risk_level", "status", "origin", "title")
    list_filter = ("incident_type", "risk_level", "status", "origin")


@admin.register(RateLimitRule)
class RateLimitRuleAdmin(admin.ModelAdmin):
    list_display = ("scope", "value", "expires_at", "revoked_at", "source_action_id")


@admin.register(Verification)
class VerificationAdmin(admin.ModelAdmin):
    list_display = ("id", "customer", "transaction", "status", "attempts", "expires_at")
    list_filter = ("status",)
    exclude = ("code_hash",)
