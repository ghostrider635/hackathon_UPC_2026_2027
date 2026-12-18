from django.urls import path

from . import views as v

admin_patterns = [
    path("dashboard", v.DashboardView.as_view(), name="dashboard"),
    path("ai/status", v.AIStatusView.as_view(), name="ai-status"),
    path("outbox/flush", v.OutboxFlushView.as_view(), name="outbox-flush"),
    path("transactions", v.TransactionListView.as_view(), name="transactions"),
    path("transactions/<uuid:transaction_id>", v.TransactionDetailView.as_view(), name="transaction-detail"),
    path("transactions/<uuid:transaction_id>/retry-analysis", v.TransactionRetryAnalysisView.as_view(), name="transaction-retry"),
    path("transactions/<uuid:transaction_id>/approve", v.TransactionApproveView.as_view(), name="transaction-approve"),
    path("transactions/<uuid:transaction_id>/reject", v.TransactionRejectView.as_view(), name="transaction-reject"),
    path("accounts", v.AccountListView.as_view(), name="accounts"),
    path("accounts/<uuid:account_id>/status", v.AccountStatusView.as_view(), name="account-status"),
    path("sessions/<uuid:session_id>/revoke", v.SessionRevokeView.as_view(), name="session-revoke"),
    path("incidents", v.IncidentListView.as_view(), name="incidents"),
    path("incidents/<uuid:incident_id>", v.IncidentStatusView.as_view(), name="incident-status"),
    path("security-events", v.SecurityEventListView.as_view(), name="security-events"),
    path("rate-limits", v.RateLimitListView.as_view(), name="rate-limits"),
    path("agent-actions", v.AgentActionListView.as_view(), name="agent-actions"),
    path("notifications", v.AdminNotificationListView.as_view(), name="notifications"),
    path("audit", v.AuditLogListView.as_view(), name="audit"),
    path("audit/verify", v.AuditVerifyView.as_view(), name="audit-verify"),
    path("integrity", v.IntegrityView.as_view(), name="integrity"),
]
