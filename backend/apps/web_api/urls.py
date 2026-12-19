"""Routes du contrat frontend (frontend/docs/API_CONTRACT_FRONTEND.md)."""
from django.urls import path

from . import demo
from . import resilience
from . import views as v

auth_patterns = [
    path("login", v.LoginView.as_view(), name="login"),
    path("register", v.RegisterView.as_view(), name="register"),
    path("me", v.MeView.as_view(), name="me"),
    path("logout", v.LogoutView.as_view(), name="logout"),
]

client_patterns = [
    path("accounts", v.AccountListView.as_view(), name="accounts"),
    path("transactions/recover", v.TransactionRecoveryView.as_view(), name="transaction-recover"),
    path("transactions", v.TransactionListView.as_view(), name="transactions"),
    path("transfers", v.TransferView.as_view(), name="transfers"),
    path("payments", v.PaymentView.as_view(), name="payments"),
    path("beneficiaries", v.BeneficiaryListView.as_view(), name="beneficiaries"),
    path("notifications", v.NotificationListView.as_view(), name="notifications"),
    path("notifications/read-all", v.NotificationReadAllView.as_view(), name="notifications-read-all"),
    path("notifications/<uuid:notification_id>/read", v.NotificationReadView.as_view(), name="notification-read"),
    path("sessions", v.SessionListView.as_view(), name="sessions"),
    path("sessions/<uuid:session_id>/revoke", v.SessionRevokeView.as_view(), name="session-revoke"),
    path("verifications", v.VerificationListView.as_view(), name="verifications"),
    path("verifications/<uuid:verification_id>/respond", v.VerificationRespondView.as_view(),
         name="verification-respond"),
]

system_patterns = [
    path("status", v.SystemStatusView.as_view(), name="status"),
]

admin_patterns = [
    path("agent-monitor", v.AgentMonitorView.as_view(), name="agent-monitor"),
    path("stats", v.StatsView.as_view(), name="web-stats"),
    path("charts", v.ChartsView.as_view(), name="web-charts"),
    path("ai-health", v.AIHealthView.as_view(), name="web-ai-health"),
    path("transactions", v.AdminTransactionListView.as_view(), name="web-transactions"),
    path("transactions/<str:reference>/intervene", v.InterveneView.as_view(), name="web-intervene"),
    path("incidents", v.AdminIncidentListView.as_view(), name="web-incidents"),
    path("incidents/<str:reference>", v.AdminIncidentDetailView.as_view(), name="web-incident-detail"),
    path("incidents/<str:reference>/resolve", v.AdminIncidentResolveView.as_view(), name="web-incident-resolve"),
    path("actions", v.AdminActionListView.as_view(), name="web-actions"),
    path("feed", v.AdminFeedView.as_view(), name="web-feed"),
]

demo_patterns = [
    path("scenarios/<str:scenario_id>/run", demo.ScenarioRunView.as_view(), name="scenario-run"),
    path("exercises/<str:scenario_id>/run", resilience.ExerciseRunView.as_view(), name="exercise-run"),
    path("ai-availability", demo.AIAvailabilityView.as_view(), name="ai-availability"),
    path("reset", demo.ResetView.as_view(), name="reset"),
]
