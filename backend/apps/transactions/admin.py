from django.contrib import admin

from .models import LedgerEntry, Transaction


@admin.register(Transaction)
class TransactionAdmin(admin.ModelAdmin):
    list_display = ("reference", "created_at", "amount", "currency", "status", "ai_decision", "risk_level", "risk_score")
    list_filter = ("status", "ai_decision", "risk_level")
    search_fields = ("reference", "idempotency_key")

    def has_change_permission(self, request, obj=None):
        return False  # toute transition passe par transaction_service


@admin.register(LedgerEntry)
class LedgerEntryAdmin(admin.ModelAdmin):
    list_display = ("id", "transaction", "account", "direction", "amount", "balance_after", "created_at")

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False
