from django.contrib import admin

from .models import Notification


@admin.register(Notification)
class NotificationAdmin(admin.ModelAdmin):
    list_display = ("created_at", "recipient_type", "customer", "severity", "title", "is_read")
    list_filter = ("recipient_type", "severity", "is_read")
