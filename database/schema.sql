-- ============================================================================
-- SyAnBank — schéma postgresql (GÉNÉRÉ depuis les migrations Django)
-- Source de vérité : backend/apps/*/migrations — régénérer : python tools/export_schema.py
-- Les tables auth_* / django_* (utilisateurs, permissions) sont créées par `manage.py migrate`.
-- Montants : NUMERIC(18,2). Tables append-only : audit_logs, ledger_entries (triggers).
-- ============================================================================

-- ---------------------------------------------------------------- accounts.0001_initial
--
-- Create model Customer
--
CREATE TABLE "customers" ("id" uuid NOT NULL PRIMARY KEY, "customer_ref" varchar(32) NOT NULL UNIQUE, "full_name" varchar(150) NOT NULL, "phone" varchar(32) NOT NULL, "failed_login_count" integer NOT NULL CHECK ("failed_login_count" >= 0), "locked_until" timestamp with time zone NULL, "created_at" timestamp with time zone NOT NULL, "updated_at" timestamp with time zone NOT NULL, "user_id" integer NOT NULL UNIQUE);
--
-- Create model BankSession
--
CREATE TABLE "bank_sessions" ("id" uuid NOT NULL PRIMARY KEY, "token_hash" varchar(64) NOT NULL UNIQUE, "status" varchar(16) NOT NULL, "ip_address" inet NULL, "user_agent" varchar(255) NOT NULL, "device_id" varchar(128) NOT NULL, "created_at" timestamp with time zone NOT NULL, "last_seen_at" timestamp with time zone NOT NULL, "expires_at" timestamp with time zone NOT NULL, "revoked_at" timestamp with time zone NULL, "revoked_reason" varchar(255) NOT NULL, "user_id" integer NOT NULL, CONSTRAINT "bank_sessions_status_valid" CHECK ("status" IN ('ACTIVE', 'REVOKED', 'EXPIRED')));
--
-- Create model Account
--
CREATE TABLE "accounts" ("id" uuid NOT NULL PRIMARY KEY, "account_number" varchar(34) NOT NULL UNIQUE, "label" varchar(64) NOT NULL, "currency" varchar(3) NOT NULL, "balance" numeric(18, 2) NOT NULL, "status" varchar(16) NOT NULL, "status_reason" varchar(255) NOT NULL, "daily_transfer_limit" numeric(18, 2) NOT NULL, "is_monitored" boolean NOT NULL, "monitoring_until" timestamp with time zone NULL, "monitoring_reason" varchar(255) NOT NULL, "created_at" timestamp with time zone NOT NULL, "updated_at" timestamp with time zone NOT NULL, "customer_id" uuid NOT NULL, CONSTRAINT "accounts_balance_non_negative" CHECK ("balance" >= 0), CONSTRAINT "accounts_limit_non_negative" CHECK ("daily_transfer_limit" >= 0), CONSTRAINT "accounts_status_valid" CHECK ("status" IN ('ACTIVE', 'RESTRICTED', 'BLOCKED')));

-- ---------------------------------------------------------------- accounts.0002_alter_account_options_alter_banksession_options
--
-- Change Meta options on account
--
-- (no-op)
--
-- Change Meta options on banksession
--
-- (no-op)

-- ---------------------------------------------------------------- accounts.0003_customer_city_customer_country_merchant_beneficiary
--
-- Add field city to customer
--
ALTER TABLE "customers" ADD COLUMN "city" varchar(64) DEFAULT '' NOT NULL;
ALTER TABLE "customers" ALTER COLUMN "city" DROP DEFAULT;
--
-- Add field country to customer
--
ALTER TABLE "customers" ADD COLUMN "country" varchar(64) DEFAULT '' NOT NULL;
ALTER TABLE "customers" ALTER COLUMN "country" DROP DEFAULT;
--
-- Create model Merchant
--
CREATE TABLE "merchants" ("id" uuid NOT NULL PRIMARY KEY, "code" varchar(32) NOT NULL UNIQUE, "name" varchar(120) NOT NULL UNIQUE, "is_active" boolean NOT NULL, "created_at" timestamp with time zone NOT NULL, "account_id" uuid NOT NULL UNIQUE);
--
-- Create model Beneficiary
--
CREATE TABLE "beneficiaries" ("id" uuid NOT NULL PRIMARY KEY, "alias" varchar(64) NOT NULL, "status" varchar(8) NOT NULL, "created_at" timestamp with time zone NOT NULL, "account_id" uuid NOT NULL, "customer_id" uuid NOT NULL, CONSTRAINT "beneficiaries_unique_per_customer" UNIQUE ("customer_id", "account_id"));

-- ---------------------------------------------------------------- actions.0001_initial
--
-- Create model AgentAction
--
CREATE TABLE "agent_actions" ("id" uuid NOT NULL PRIMARY KEY, "action_id" varchar(64) NOT NULL UNIQUE, "action_type" varchar(32) NOT NULL, "target_type" varchar(16) NOT NULL, "target_id" varchar(64) NOT NULL, "status" varchar(8) NOT NULL, "verified" boolean NOT NULL, "reason" varchar(500) NOT NULL, "incident_ref" varchar(64) NOT NULL, "parameters" jsonb NOT NULL, "requested_by" varchar(64) NOT NULL, "request_fingerprint" varchar(64) NOT NULL, "result_state" jsonb NOT NULL, "error_code" varchar(64) NOT NULL, "error_message" varchar(500) NOT NULL, "created_at" timestamp with time zone NOT NULL, "completed_at" timestamp with time zone NULL, CONSTRAINT "agent_actions_status_valid" CHECK ("status" IN ('PENDING', 'SUCCESS', 'FAILED')));

-- ---------------------------------------------------------------- transactions.0001_initial
--
-- Create model Transaction
--
CREATE TABLE "transactions" ("id" uuid NOT NULL PRIMARY KEY, "reference" varchar(32) NOT NULL UNIQUE, "idempotency_key" varchar(64) NOT NULL, "request_fingerprint" varchar(64) NOT NULL, "type" varchar(16) NOT NULL, "amount" numeric(18, 2) NOT NULL, "currency" varchar(3) NOT NULL, "description" varchar(140) NOT NULL, "channel" varchar(8) NOT NULL, "status" varchar(24) NOT NULL, "failure_reason" varchar(255) NOT NULL, "ai_decision" varchar(8) NOT NULL, "risk_score" numeric(5, 2) NULL, "risk_level" varchar(16) NOT NULL, "ai_analysis_id" varchar(64) NOT NULL, "decision_reasons" jsonb NOT NULL, "analysis_attempts" integer NOT NULL CHECK ("analysis_attempts" >= 0), "last_analysis_error" varchar(255) NOT NULL, "client_ip" inet NULL, "device_id" varchar(128) NOT NULL, "created_at" timestamp with time zone NOT NULL, "updated_at" timestamp with time zone NOT NULL, "executed_at" timestamp with time zone NULL, "destination_account_id" uuid NOT NULL, "initiated_by_id" integer NOT NULL, "source_account_id" uuid NOT NULL);
--
-- Create model LedgerEntry
--
CREATE TABLE "ledger_entries" ("id" bigint NOT NULL PRIMARY KEY GENERATED BY DEFAULT AS IDENTITY, "direction" varchar(6) NOT NULL, "amount" numeric(18, 2) NOT NULL, "balance_after" numeric(18, 2) NOT NULL, "created_at" timestamp with time zone NOT NULL, "account_id" uuid NOT NULL, "transaction_id" uuid NOT NULL);
--
-- Create index transaction_source__699296_idx on field(s) source_account, created_at of model transaction
--
CREATE INDEX "transaction_source__699296_idx" ON "transactions" ("source_account_id", "created_at");
--
-- Create index transaction_status_94cf9d_idx on field(s) status, created_at of model transaction
--
CREATE INDEX "transaction_status_94cf9d_idx" ON "transactions" ("status", "created_at");
--
-- Create constraint transactions_idempotency_unique on model transaction
--
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_idempotency_unique" UNIQUE ("initiated_by_id", "idempotency_key");
--
-- Create constraint transactions_amount_positive on model transaction
--
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_amount_positive" CHECK ("amount" > 0);
--
-- Create constraint transactions_distinct_accounts on model transaction
--
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_distinct_accounts" CHECK (NOT ("source_account_id" = ("destination_account_id")));
--
-- Create constraint transactions_status_valid on model transaction
--
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_status_valid" CHECK ("status" IN ('PENDING_ANALYSIS', 'PENDING_VERIFICATION', 'SUSPENDED', 'COMPLETED', 'REJECTED', 'FAILED'));
--
-- Create constraint ledger_amount_positive on model ledgerentry
--
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_amount_positive" CHECK ("amount" > 0);
--
-- Create constraint ledger_one_entry_per_direction on model ledgerentry
--
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_one_entry_per_direction" UNIQUE ("transaction_id", "direction");

-- ---------------------------------------------------------------- security.0001_initial
--
-- Create model RateLimitRule
--
CREATE TABLE "rate_limit_rules" ("id" uuid NOT NULL PRIMARY KEY, "scope" varchar(16) NOT NULL, "value" varchar(64) NOT NULL, "reason" varchar(500) NOT NULL, "source_action_id" varchar(64) NOT NULL, "expires_at" timestamp with time zone NOT NULL, "revoked_at" timestamp with time zone NULL, "created_at" timestamp with time zone NOT NULL);
--
-- Create model SecurityEvent
--
CREATE TABLE "security_events" ("id" uuid NOT NULL PRIMARY KEY, "event_type" varchar(32) NOT NULL, "severity" varchar(16) NOT NULL, "source_ip" inet NULL, "path" varchar(255) NOT NULL, "details" jsonb NOT NULL, "created_at" timestamp with time zone NOT NULL, "session_id" uuid NULL, "user_id" integer NULL);
--
-- Create model Incident
--
CREATE TABLE "incidents" ("id" uuid NOT NULL PRIMARY KEY, "reference" varchar(32) NOT NULL UNIQUE, "incident_type" varchar(16) NOT NULL, "status" varchar(16) NOT NULL, "risk_level" varchar(16) NOT NULL, "origin" varchar(8) NOT NULL, "title" varchar(200) NOT NULL, "description" text NOT NULL, "ai_analysis_id" varchar(64) NOT NULL, "created_at" timestamp with time zone NOT NULL, "updated_at" timestamp with time zone NOT NULL, "resolved_at" timestamp with time zone NULL, "customer_id" uuid NULL, "transaction_id" uuid NULL, "security_event_id" uuid NULL, CONSTRAINT "incidents_status_valid" CHECK ("status" IN ('OPEN', 'INVESTIGATING', 'CONTAINED', 'RESOLVED', 'FALSE_POSITIVE')));
--
-- Create model Verification
--
CREATE TABLE "verifications" ("id" uuid NOT NULL PRIMARY KEY, "status" varchar(16) NOT NULL, "reason" varchar(255) NOT NULL, "requested_by" varchar(8) NOT NULL, "code_hash" varchar(64) NOT NULL, "attempts" smallint NOT NULL CHECK ("attempts" >= 0), "max_attempts" smallint NOT NULL CHECK ("max_attempts" >= 0), "expires_at" timestamp with time zone NOT NULL, "responded_at" timestamp with time zone NULL, "created_at" timestamp with time zone NOT NULL, "customer_id" uuid NOT NULL, "transaction_id" uuid NULL, CONSTRAINT "verifications_status_valid" CHECK ("status" IN ('PENDING', 'CONFIRMED', 'DENIED', 'EXPIRED')));

-- ---------------------------------------------------------------- ai_integration.0001_initial
--
-- Create model AIAnalysis
--
CREATE TABLE "ai_analyses" ("id" uuid NOT NULL PRIMARY KEY, "analysis_type" varchar(8) NOT NULL, "external_analysis_id" varchar(64) NOT NULL, "succeeded" boolean NOT NULL, "decision" varchar(16) NOT NULL, "risk_score" numeric(5, 2) NULL, "risk_level" varchar(16) NOT NULL, "request_payload" jsonb NOT NULL, "response_payload" jsonb NULL, "error" varchar(500) NOT NULL, "latency_ms" integer NULL CHECK ("latency_ms" >= 0), "created_at" timestamp with time zone NOT NULL, "security_event_id" uuid NULL, "transaction_id" uuid NULL);
--
-- Create model OutboundEvent
--
CREATE TABLE "outbound_events" ("id" uuid NOT NULL PRIMARY KEY, "event_type" varchar(24) NOT NULL, "payload" jsonb NOT NULL, "status" varchar(8) NOT NULL, "attempts" integer NOT NULL CHECK ("attempts" >= 0), "last_error" varchar(500) NOT NULL, "next_attempt_at" timestamp with time zone NULL, "created_at" timestamp with time zone NOT NULL, "sent_at" timestamp with time zone NULL, "security_event_id" uuid NULL);

-- ---------------------------------------------------------------- ai_integration.0002_alter_outboundevent_options
--
-- Change Meta options on outboundevent
--
-- (no-op)

-- ---------------------------------------------------------------- audit.0001_initial
--
-- Create model AuditChainHead
--
CREATE TABLE "audit_chain_head" ("id" smallint NOT NULL PRIMARY KEY CHECK ("id" >= 0), "last_hash" varchar(64) NOT NULL, "entries" bigint NOT NULL CHECK ("entries" >= 0));
--
-- Create model AuditLog
--
CREATE TABLE "audit_logs" ("id" bigint NOT NULL PRIMARY KEY GENERATED BY DEFAULT AS IDENTITY, "event_id" uuid NOT NULL UNIQUE, "action" varchar(64) NOT NULL, "actor_type" varchar(16) NOT NULL, "actor_id" varchar(64) NOT NULL, "target_type" varchar(32) NOT NULL, "target_id" varchar(64) NOT NULL, "request_id" varchar(64) NOT NULL, "ip_address" inet NULL, "details" jsonb NOT NULL, "created_at" timestamp with time zone NOT NULL, "prev_hash" varchar(64) NOT NULL, "hash" varchar(64) NOT NULL UNIQUE);

-- ---------------------------------------------------------------- audit.0002_append_only_triggers

                CREATE OR REPLACE FUNCTION audit_logs_append_only() RETURNS trigger AS $$
                BEGIN RAISE EXCEPTION 'audit_logs est append-only (UPDATE/DELETE interdits)'; END;
                $$ LANGUAGE plpgsql;
                
CREATE TRIGGER audit_logs_no_mutation BEFORE UPDATE OR DELETE ON audit_logs FOR EACH ROW EXECUTE FUNCTION audit_logs_append_only();

-- ---------------------------------------------------------------- notifications.0001_initial
--
-- Create model Notification
--
CREATE TABLE "notifications" ("id" uuid NOT NULL PRIMARY KEY, "recipient_type" varchar(8) NOT NULL, "title" varchar(150) NOT NULL, "message" text NOT NULL, "severity" varchar(16) NOT NULL, "related_type" varchar(32) NOT NULL, "related_id" varchar(64) NOT NULL, "is_read" boolean NOT NULL, "created_at" timestamp with time zone NOT NULL, "customer_id" uuid NULL);

-- ---------------------------------------------------------------- security.0002_alter_securityevent_event_type
--
-- Alter field event_type on securityevent
--
-- (no-op)

-- ---------------------------------------------------------------- security.0003_alter_incident_options_and_more
--
-- Change Meta options on incident
--
-- (no-op)
--
-- Alter field event_type on securityevent
--
-- (no-op)

-- ---------------------------------------------------------------- security.0004_alter_securityevent_event_type
--
-- Alter field event_type on securityevent
--
-- (no-op)

-- ---------------------------------------------------------------- transactions.0002_append_only_triggers

                CREATE OR REPLACE FUNCTION ledger_entries_append_only() RETURNS trigger AS $$
                BEGIN RAISE EXCEPTION 'ledger_entries est append-only (UPDATE/DELETE interdits)'; END;
                $$ LANGUAGE plpgsql;
                
CREATE TRIGGER ledger_entries_no_mutation BEFORE UPDATE OR DELETE ON ledger_entries FOR EACH ROW EXECUTE FUNCTION ledger_entries_append_only();

-- ---------------------------------------------------------------- transactions.0003_alter_transaction_options
--
-- Change Meta options on transaction
--
-- (no-op)

-- ---------------------------------------------------------------- transactions.0004_alter_transaction_type
--
-- Alter field type on transaction
--
-- (no-op)
