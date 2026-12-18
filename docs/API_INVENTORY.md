# Inventaire des routes API — SyAnBank (v1)

> Fichier **généré** par `python tools/api_inventory.py` — ne pas éditer à la main.
> OWASP API9 : toute route exposée doit figurer ici ; un test échoue en cas de dérive.
> Version d'API : `X-API-Version: 1` (en-tête de chaque réponse). Hôtes : backend `.env` `ALLOWED_HOSTS`,
> IA `.env` `AI_BASE_URL`. Admin Django (`/django-admin/`) hors inventaire : désactivé en production.

| Route | Méthodes | Vue | Authentification | Permissions | Limites de débit |
|---|---|---|---|---|---|
| `/api/actions/<str:action_id>` | GET | ActionDetailView | ServiceAPIKeyAuthentication | IsService | IdentityRateThrottle |
| `/api/actions/execute` | POST | ExecuteActionView | ServiceAPIKeyAuthentication | IsService | IdentityRateThrottle, AgentActionThrottle |
| `/api/admin/accounts` | GET | AccountListView | BankSessionAuthentication | IsBankAdmin | IdentityRateThrottle |
| `/api/admin/accounts/<uuid:account_id>/status` | POST | AccountStatusView | BankSessionAuthentication | HasBankPermission[accounts.change_account_status] | IdentityRateThrottle |
| `/api/admin/agent-actions` | GET | AgentActionListView | BankSessionAuthentication | IsBankAdmin | IdentityRateThrottle |
| `/api/admin/ai/status` | GET | AIStatusView | BankSessionAuthentication | IsBankAdmin | IdentityRateThrottle |
| `/api/admin/audit` | GET | AuditLogListView | BankSessionAuthentication | IsBankAdmin | IdentityRateThrottle |
| `/api/admin/audit/verify` | GET | AuditVerifyView | BankSessionAuthentication | IsBankAdmin | IdentityRateThrottle, AdminHeavyThrottle |
| `/api/admin/dashboard` | GET | DashboardView | BankSessionAuthentication | IsBankAdmin | IdentityRateThrottle |
| `/api/admin/incidents` | GET | IncidentListView | BankSessionAuthentication | IsBankAdmin | IdentityRateThrottle |
| `/api/admin/incidents/<uuid:incident_id>` | PATCH | IncidentStatusView | BankSessionAuthentication | HasBankPermission[security.manage_incident] | IdentityRateThrottle |
| `/api/admin/integrity` | GET | IntegrityView | BankSessionAuthentication | IsBankAdmin | IdentityRateThrottle, AdminHeavyThrottle |
| `/api/admin/notifications` | GET | AdminNotificationListView | BankSessionAuthentication | IsBankAdmin | IdentityRateThrottle |
| `/api/admin/outbox/flush` | POST | OutboxFlushView | BankSessionAuthentication | HasBankPermission[ai_integration.flush_outbox] | IdentityRateThrottle, AdminHeavyThrottle |
| `/api/admin/rate-limits` | GET | RateLimitListView | BankSessionAuthentication | IsBankAdmin | IdentityRateThrottle |
| `/api/admin/security-events` | GET | SecurityEventListView | BankSessionAuthentication | IsBankAdmin | IdentityRateThrottle |
| `/api/admin/sessions/<uuid:session_id>/revoke` | POST | SessionRevokeView | BankSessionAuthentication | HasBankPermission[accounts.revoke_bank_session] | IdentityRateThrottle |
| `/api/admin/transactions` | GET | TransactionListView | BankSessionAuthentication | IsBankAdmin | IdentityRateThrottle |
| `/api/admin/transactions/<uuid:transaction_id>` | GET | TransactionDetailView | BankSessionAuthentication | IsBankAdmin | IdentityRateThrottle |
| `/api/admin/transactions/<uuid:transaction_id>/approve` | POST | TransactionApproveView | BankSessionAuthentication | HasBankPermission[transactions.approve_transaction] | IdentityRateThrottle |
| `/api/admin/transactions/<uuid:transaction_id>/reject` | POST | TransactionRejectView | BankSessionAuthentication | HasBankPermission[transactions.approve_transaction] | IdentityRateThrottle |
| `/api/admin/transactions/<uuid:transaction_id>/retry-analysis` | POST | TransactionRetryAnalysisView | BankSessionAuthentication | HasBankPermission[transactions.retry_transaction_analysis] | IdentityRateThrottle |
| `/api/auth/login` | POST | LoginView | — | AllowAny | IdentityRateThrottle, LoginThrottle |
| `/api/auth/logout` | POST | LogoutView | BankSessionAuthentication | IsAuthenticated | IdentityRateThrottle |
| `/api/client/accounts` | GET | AccountListView | BankSessionAuthentication | IsBankClient | IdentityRateThrottle |
| `/api/client/accounts/<uuid:account_id>/transactions` | GET | AccountTransactionListView | BankSessionAuthentication | IsBankClient | IdentityRateThrottle |
| `/api/client/me` | GET | MeView | BankSessionAuthentication | IsBankClient | IdentityRateThrottle |
| `/api/client/notifications` | GET | ClientNotificationListView | BankSessionAuthentication | IsBankClient | IdentityRateThrottle |
| `/api/client/notifications/<uuid:notification_id>/read` | POST | ClientNotificationReadView | BankSessionAuthentication | IsBankClient | IdentityRateThrottle |
| `/api/client/sessions` | GET | SessionListView | BankSessionAuthentication | IsBankClient | IdentityRateThrottle |
| `/api/client/transfers` | GET, POST | TransferCollectionView | BankSessionAuthentication | IsBankClient | IdentityRateThrottle (+ par méthode) |
| `/api/client/transfers/<uuid:transaction_id>` | GET | TransferDetailView | BankSessionAuthentication | IsBankClient | IdentityRateThrottle |
| `/api/client/verifications` | GET | ClientVerificationListView | BankSessionAuthentication | IsBankClient | IdentityRateThrottle |
| `/api/client/verifications/<uuid:verification_id>/respond` | POST | ClientVerificationRespondView | BankSessionAuthentication | IsBankClient | IdentityRateThrottle, VerificationThrottle |
| `/api/incidents` | POST | ServiceIncidentCreateView | ServiceAPIKeyAuthentication | IsService | IdentityRateThrottle |
| `/api/incidents/<str:reference>` | GET | ServiceIncidentDetailView | ServiceAPIKeyAuthentication | IsService | IdentityRateThrottle |
| `/health` | GET | health | _OptionalServiceAuth | AllowAny | IdentityRateThrottle |
