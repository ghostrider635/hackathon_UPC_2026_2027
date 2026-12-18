from django.contrib import admin

from .models import AIAnalysis, OutboundEvent


@admin.register(AIAnalysis)
class AIAnalysisAdmin(admin.ModelAdmin):
    list_display = ("created_at", "analysis_type", "succeeded", "decision", "risk_level", "risk_score", "latency_ms", "error")
    list_filter = ("analysis_type", "succeeded", "decision", "risk_level")


@admin.register(OutboundEvent)
class OutboundEventAdmin(admin.ModelAdmin):
    list_display = ("created_at", "event_type", "status", "attempts", "next_attempt_at", "last_error")
    list_filter = ("event_type", "status")
