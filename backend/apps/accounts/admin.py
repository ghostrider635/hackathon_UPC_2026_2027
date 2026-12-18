from django.contrib import admin

from .models import Account, BankSession, Customer


@admin.register(Customer)
class CustomerAdmin(admin.ModelAdmin):
    list_display = ("customer_ref", "full_name", "user", "failed_login_count", "locked_until")
    search_fields = ("customer_ref", "full_name", "user__username")


@admin.register(Account)
class AccountAdmin(admin.ModelAdmin):
    list_display = ("account_number", "customer", "currency", "balance", "status", "is_monitored")
    list_filter = ("status", "currency", "is_monitored")
    search_fields = ("account_number", "customer__customer_ref")
    readonly_fields = ("balance",)  # le solde ne se modifie que via le grand livre


@admin.register(BankSession)
class BankSessionAdmin(admin.ModelAdmin):
    list_display = ("id", "user", "status", "ip_address", "created_at", "expires_at")
    list_filter = ("status",)
    exclude = ("token_hash",)
