"""Tests de non-régression des contrôles OWASP Top 10:2025 (voir docs/SECURITY.md)."""
import hashlib
import json
import logging
import time
from datetime import timedelta
from decimal import Decimal

import pytest
from django.core.checks import run_checks
from django.utils import timezone
from rest_framework.test import APIClient

from apps.accounts.models import Account, BankSession
from apps.actions.models import AgentAction
from apps.core import signing
from apps.core.enums import SecurityEventType, SessionStatus
from apps.notifications.models import Notification
from apps.security.models import SecurityEvent

from .conftest import PASSWORD, SERVICE_KEY, client_for, execute_action, login, transfer


def events(event_type):
    return SecurityEvent.objects.filter(event_type=event_type)


# --------------------------------------------------------------------------- #
# A01 — Broken Access Control
# --------------------------------------------------------------------------- #
class TestA01AccessControl:
    def test_client_cannot_read_other_client_transfer(self, alice, bob, alice_client):
        tx = transfer(alice_client, alice[1], bob[1], "1.00").data
        from .conftest import make_customer

        make_customer("eve", "CUS-E", "ACC-EVE-0001")
        eve = client_for("eve")
        listed = eve.get("/api/client/transactions").json()
        assert listed["total"] == 0 and tx["id"] not in str(listed)
        # le bénéficiaire d'Alice n'est pas utilisable par Ève
        from apps.accounts.models import Beneficiary

        foreign = Beneficiary.objects.get(customer=alice[0])
        body = {"account_id": str(alice[1].pk), "beneficiary_id": str(foreign.pk), "amount": "1.00", "currency": "USD"}
        response = eve.post("/api/client/transfers", body, format="json", HTTP_IDEMPOTENCY_KEY="eve-key-0001")
        assert response.status_code == 404

    def test_client_cannot_reach_admin_or_service(self, alice_client):
        assert alice_client.get("/api/admin/dashboard").status_code == 403
        assert execute_action(alice_client, "NOTIFY_ADMIN", "IP", "1.2.3.4").status_code == 401

    def test_service_key_cannot_reach_client_or_admin(self, service_client):
        assert service_client.get("/api/auth/me").status_code == 401
        assert service_client.get("/api/admin/dashboard").status_code == 401

    def test_admin_ip_allowlist(self, admin_client, settings):
        settings.ADMIN_ALLOWED_IPS = ["10.0.0.200"]
        response = admin_client.get("/api/admin/dashboard")  # admin_client vient de 10.0.0.99
        assert response.status_code == 404
        assert events(SecurityEventType.ACCESS_DENIED).exists()

    def test_django_admin_hidden_when_disabled(self, settings):
        settings.DJANGO_ADMIN_ENABLED = False
        assert APIClient().get("/django-admin/").status_code == 404

    def test_agent_cannot_revoke_admin_session(self, admin_client, service_client):
        response = execute_action(service_client, "REVOKE_SESSION", "SESSION", admin_client.session_id)
        assert response.data["status"] == "FAILED"
        assert response.data["error"]["code"] == "PROTECTED_TARGET"
        assert BankSession.objects.get(pk=admin_client.session_id).status == SessionStatus.ACTIVE

    def test_privilege_escalation_attempt_is_logged(self, alice_client):
        alice_client.get("/api/admin/transactions")
        assert events(SecurityEventType.ACCESS_DENIED).filter(severity="HIGH").exists()


# --------------------------------------------------------------------------- #
# A02 — Security Misconfiguration
# --------------------------------------------------------------------------- #
class TestA02Misconfiguration:
    def test_security_headers_on_api(self, alice_client):
        response = alice_client.get("/api/client/accounts")
        assert response["Cache-Control"].startswith("no-store")
        assert "default-src 'none'" in response["Content-Security-Policy"]
        assert response["X-Content-Type-Options"] == "nosniff"
        assert response["X-Frame-Options"] == "DENY"
        assert "camera=()" in response["Permissions-Policy"]

    def test_production_checks_block_weak_config(self, settings):
        settings.DEBUG = False
        settings.SECRET_KEY = "short"
        settings.SERVICE_API_KEY = "change-me"
        settings.DEMO_OTP_IN_NOTIFICATION = True
        settings.ALLOWED_HOSTS = ["*"]
        ids = {issue.id for issue in run_checks(tags=["syanbank"])}
        assert {"syanbank.E001", "syanbank.E002", "syanbank.E004", "syanbank.E005"} <= ids

    def test_production_checks_pass_with_strong_config(self, settings):
        settings.DEBUG = False
        settings.SECRET_KEY = "k" * 20 + "Zx9#qL2!vR7@pT4$wN6%yB8^mC1&" + "j" * 10
        settings.SERVICE_API_KEY = "Q7v9-Xk2p_Lm4Rt8Zw1Yb6Nc3Hd5Jf0Gs"
        settings.AI_SERVICE_API_KEY = settings.SERVICE_API_KEY
        settings.ALLOWED_HOSTS = ["192.168.10.1"]
        settings.DEMO_OTP_IN_NOTIFICATION = False
        errors = [i for i in run_checks(tags=["syanbank"]) if i.level >= 40]
        assert errors == []

    def test_unknown_route_returns_generic_json(self):
        response = APIClient().get("/api/does-not-exist")
        assert response.status_code == 404
        assert response.json()["error"]["code"] == "NOT_FOUND"


# --------------------------------------------------------------------------- #
# A03 — Software Supply Chain Failures
# --------------------------------------------------------------------------- #
class TestA03SupplyChain:
    def test_lockfile_pins_every_package_with_hashes(self):
        from pathlib import Path

        lock = (Path(__file__).resolve().parent.parent / "requirements.lock").read_text(encoding="utf-8")
        packages = [line for line in lock.splitlines() if line and line[0].isalpha()]
        assert packages and all("==" in p for p in packages)
        assert lock.count("--hash=sha256:") >= len(packages)


# --------------------------------------------------------------------------- #
# A04 — Cryptographic Failures
# --------------------------------------------------------------------------- #
class TestA04Crypto:
    def test_argon2_is_primary_hasher_in_production_settings(self):
        import importlib

        prod = importlib.import_module("config.settings")
        assert prod.PASSWORD_HASHERS[0].endswith("Argon2PasswordHasher")

    def test_session_token_and_otp_never_stored_in_clear(self, alice, alice_client):
        token = alice_client._credentials["HTTP_AUTHORIZATION"].split()[1]
        session = BankSession.objects.get(pk=alice_client.session_id)
        assert session.token_hash == hashlib.sha256(token.encode()).hexdigest()
        assert token not in json.dumps(list(BankSession.objects.values_list("token_hash", flat=True)))

    def test_ai_client_verifies_tls_and_refuses_redirects(self, settings):
        from apps.ai_integration.services.ai_client import HttpAIClient

        client = HttpAIClient("https://ai.local", "k", 1, 1, ca_bundle=None)
        assert client.session.verify is True and client.session.max_redirects == 0


# --------------------------------------------------------------------------- #
# A05 — Injection
# --------------------------------------------------------------------------- #
class TestA05Injection:
    @pytest.mark.parametrize("payload", [
        {"beneficiary_id": "x'; DROP TABLE accounts;--"},
        {"description": "<script>alert(1)</script>"},
        {"description": "ligne1\nFAKE LOG ENTRY"},
        {"currency": "usd"},
    ])
    def test_transfer_input_is_strictly_validated(self, alice, bob, alice_client, payload):
        from .conftest import ensure_beneficiary

        beneficiary = ensure_beneficiary(alice[0], bob[1])
        body = {"account_id": str(alice[1].pk), "beneficiary_id": str(beneficiary.pk), "amount": "1.00",
                "currency": "USD", **payload}
        response = alice_client.post("/api/client/transfers", body, format="json", HTTP_IDEMPOTENCY_KEY="inj-key-0001")
        assert response.status_code == 400

    def test_xss_in_query_is_blocked(self, alice_client):
        response = alice_client.get("/api/client/transactions?search=<script>alert(1)</script>")
        assert response.status_code == 400
        assert events(SecurityEventType.SUSPICIOUS_INPUT).exists()

    def test_log_injection_is_neutralized(self):
        from apps.core.context import LogInjectionFilter

        record = logging.LogRecord("x", logging.INFO, __file__, 1, "user=%s", ("bob\n2026 CRITICAL fake",), None)
        LogInjectionFilter().filter(record)
        assert "\n" not in record.getMessage()


# --------------------------------------------------------------------------- #
# A06 — Insecure Design
# --------------------------------------------------------------------------- #
class TestA06InsecureDesign:
    def test_agent_circuit_breaker(self, alice, service_client, settings):
        settings.AI_ACTION_MAX_PER_MINUTE = 3
        statuses = [
            execute_action(service_client, "NOTIFY_ADMIN", "IP", "10.1.2.3").data for _ in range(5)
        ]
        assert [s["status"] for s in statuses[:3]] == ["SUCCESS"] * 3
        assert statuses[4]["error"]["code"] == "ACTION_RATE_EXCEEDED"
        assert events(SecurityEventType.AGENT_ACTION_THROTTLED).count() == 1
        assert Notification.objects.filter(recipient_type="ADMIN", title__contains="AGENT_ACTION_THROTTLED").exists()

    def test_action_parameters_are_bounded(self, service_client):
        deep = {"a": {"b": {"c": {"d": {"e": 1}}}}}
        assert execute_action(service_client, "NOTIFY_ADMIN", "IP", "1.2.3.4", parameters=deep).status_code == 400
        big = {"message": "x" * 5000}
        assert execute_action(service_client, "NOTIFY_ADMIN", "IP", "1.2.3.4", parameters=big).status_code == 400


# --------------------------------------------------------------------------- #
# A07 — Authentication Failures
# --------------------------------------------------------------------------- #
class TestA07Authentication:
    def test_no_account_enumeration_on_lockout(self, alice, settings):
        client = APIClient(REMOTE_ADDR="10.7.7.7")
        known = [login(client, "alice", "bad").status_code for _ in range(settings.LOGIN_MAX_ATTEMPTS)]
        unknown = [login(client, "ghost-user", "bad").status_code for _ in range(settings.LOGIN_MAX_ATTEMPTS)]
        assert known == unknown  # même séquence 401... puis 423

    def test_admin_brute_force_is_locked(self, admin_client, settings):
        client = APIClient(REMOTE_ADDR="10.7.7.8")
        for _ in range(settings.LOGIN_MAX_ATTEMPTS):
            login(client, "admin", "bad")
        assert login(client, "admin", PASSWORD).status_code == 423
        assert Notification.objects.filter(recipient_type="ADMIN", severity="CRITICAL").exists()

    def test_credential_stuffing_ip_throttle(self, alice, settings):
        settings.LOGIN_IP_MAX_FAILURES = 4
        client = APIClient(REMOTE_ADDR="10.7.7.9")
        for i in range(4):
            login(client, f"user{i}", "bad")
        assert login(client, "alice", PASSWORD).status_code == 429
        assert events(SecurityEventType.LOGIN_IP_THROTTLED).exists()

    def test_absolute_session_lifetime(self, alice, alice_client):
        BankSession.objects.filter(pk=alice_client.session_id).update(created_at=timezone.now() - timedelta(hours=9))
        assert alice_client.get("/api/auth/me").status_code == 401

    def test_admin_session_ttl_is_shorter(self, admin_client, settings):
        session = BankSession.objects.get(pk=admin_client.session_id)
        ttl = (session.expires_at - session.created_at).total_seconds() / 60
        assert ttl <= settings.ADMIN_SESSION_TTL_MINUTES + 1

    def test_active_sessions_are_capped(self, alice, settings):
        settings.MAX_ACTIVE_SESSIONS = 2
        first = client_for("alice")
        client_for("alice")
        client_for("alice")
        assert BankSession.objects.filter(user__username="alice", status=SessionStatus.ACTIVE).count() == 2
        assert first.get("/api/auth/me").status_code == 401  # la plus ancienne est révoquée

    def test_ip_change_raises_anomaly_and_revokes_admin(self, alice, alice_client, admin_client):
        alice_client.defaults["REMOTE_ADDR"] = "10.55.0.1"
        assert alice_client.get("/api/auth/me").status_code == 200  # client : signalé, non bloqué
        admin_client.defaults["REMOTE_ADDR"] = "10.55.0.2"
        assert admin_client.get("/api/admin/dashboard").status_code == 401  # admin : session révoquée
        assert events(SecurityEventType.SESSION_ANOMALY).count() == 2


# --------------------------------------------------------------------------- #
# A08 — Software or Data Integrity Failures
# --------------------------------------------------------------------------- #
class TestA08Integrity:
    def _signed(self, body: dict, *, key=SERVICE_KEY, ts=None, path="/api/actions/execute"):
        data = json.dumps(body).encode()
        timestamp = str(ts or int(time.time()))
        return data, {
            "HTTP_X_SYANBANK_TIMESTAMP": timestamp,
            "HTTP_X_SYANBANK_SIGNATURE": signing.compute_signature(key, timestamp, "POST", path, data),
        }

    def _body(self, action_id):
        return {"action_id": action_id, "action_type": "NOTIFY_ADMIN", "target_type": "IP",
                "target_id": "1.2.3.4", "reason": "test"}

    def test_signed_requests_required(self, service_client, settings):
        settings.REQUIRE_SIGNED_SERVICE_REQUESTS = True
        unsigned = service_client.post("/api/actions/execute", self._body("sig-test-0001"), format="json")
        assert unsigned.status_code == 401
        assert events(SecurityEventType.INVALID_SIGNATURE).exists()

        data, headers = self._signed(self._body("sig-test-0002"))
        ok = service_client.generic("POST", "/api/actions/execute", data, "application/json", **headers)
        assert ok.status_code == 200, ok.content

        replay = service_client.generic("POST", "/api/actions/execute", data, "application/json", **headers)
        assert replay.status_code == 401  # rejeu de la même signature

    def test_tampered_or_stale_signature_rejected(self, service_client, settings):
        settings.REQUIRE_SIGNED_SERVICE_REQUESTS = True
        data, headers = self._signed(self._body("sig-test-0003"))
        tampered = data.replace(b"1.2.3.4", b"6.6.6.6")
        assert service_client.generic("POST", "/api/actions/execute", tampered, "application/json", **headers).status_code == 401
        data, headers = self._signed(self._body("sig-test-0004"), ts=int(time.time()) - 3600)
        assert service_client.generic("POST", "/api/actions/execute", data, "application/json", **headers).status_code == 401

    def test_ledger_reconciliation_detects_tampered_balance(self, alice, bob, alice_client, admin_client):
        transfer(alice_client, alice[1], bob[1], "10.00")
        assert admin_client.get("/api/admin/integrity").data["valid"] is True
        Account.objects.filter(pk=bob[1].pk).update(balance=Decimal("999999.00"))  # falsification directe
        report = admin_client.get("/api/admin/integrity").data
        assert report["valid"] is False
        assert report["ledger"]["issues"][0]["type"] == "BALANCE_MISMATCH"

    def test_maintenance_alerts_on_integrity_violation(self, alice, bob, alice_client):
        from django.core.management import call_command

        transfer(alice_client, alice[1], bob[1], "10.00")
        Account.objects.filter(pk=bob[1].pk).update(balance=Decimal("1.00"))
        call_command("maintenance")
        assert events(SecurityEventType.INTEGRITY_VIOLATION).filter(severity="CRITICAL").exists()


# --------------------------------------------------------------------------- #
# A09 — Security Logging & Alerting Failures
# --------------------------------------------------------------------------- #
class TestA09Logging:
    def test_invalid_service_key_is_critical_and_alerts(self):
        attacker = APIClient(REMOTE_ADDR="10.9.9.9")
        attacker.credentials(HTTP_AUTHORIZATION="Bearer stolen-or-guessed")
        execute_action(attacker, "NOTIFY_ADMIN", "IP", "1.2.3.4")
        event = events(SecurityEventType.INVALID_SERVICE_CREDENTIALS).get()
        assert event.severity == "CRITICAL" and event.source_ip == "10.9.9.9"
        assert Notification.objects.filter(recipient_type="ADMIN", severity="CRITICAL").exists()

    def test_alert_flood_is_deduplicated(self):
        attacker = APIClient(REMOTE_ADDR="10.9.9.10")
        attacker.credentials(HTTP_AUTHORIZATION="Bearer bad")
        for _ in range(10):
            execute_action(attacker, "NOTIFY_ADMIN", "IP", "1.2.3.4")
        assert events(SecurityEventType.INVALID_SERVICE_CREDENTIALS).count() == 1

    def test_security_events_reach_ai_without_secrets(self, fake_ai):
        attacker = APIClient(REMOTE_ADDR="10.9.9.11")
        attacker.credentials(HTTP_AUTHORIZATION="Bearer leaked-token-value")
        execute_action(attacker, "NOTIFY_ADMIN", "IP", "1.2.3.4")
        sent = json.dumps(fake_ai.cyber_payloads)
        assert "INVALID_SERVICE_CREDENTIALS" in sent and "leaked-token-value" not in sent


# --------------------------------------------------------------------------- #
# A10 — Mishandling of Exceptional Conditions
# --------------------------------------------------------------------------- #
class TestA10ExceptionalConditions:
    def test_unexpected_ai_error_fails_safe(self, alice, bob, alice_client, fake_ai):
        def boom(payload):
            raise ZeroDivisionError("bug inattendu")

        fake_ai.on_analyze = boom
        response = transfer(alice_client, alice[1], bob[1], "25.00")
        assert response.status_code == 200  # contrat frontend : PENDING_ANALYSIS, jamais une 5xx
        assert response.data["status"] == "PENDING_ANALYSIS"
        assert Account.objects.get(pk=alice[1].pk).balance == Decimal("10000.00")

    def test_invalid_admin_filter_is_400_not_500(self, admin_client):
        assert admin_client.get("/api/admin/security-events?source_ip=not-an-ip").status_code == 400
        assert admin_client.get("/api/admin/transactions?status=WHATEVER").status_code == 400

    def test_deeply_nested_json_rejected(self, alice_client):
        nested = "[" * 50 + "]" * 50
        response = alice_client.generic("POST", "/api/client/transfers", nested, "application/json",
                                        HTTP_IDEMPOTENCY_KEY="nest-key-0001")
        assert response.status_code == 400

    def test_oversized_body_rejected(self, alice_client):
        body = json.dumps({"description": "a" * 200_000})
        response = alice_client.generic("POST", "/api/client/transfers", body, "application/json",
                                        HTTP_IDEMPOTENCY_KEY="big-key-0001")
        assert response.status_code in (400, 413)

    def test_errors_never_leak_internals(self, alice_client):
        response = alice_client.post("/api/client/transfers", "{not json", content_type="application/json",
                                     HTTP_IDEMPOTENCY_KEY="bad-json-0001")
        assert response.status_code == 400
        text = json.dumps(response.json())
        assert "Traceback" not in text and "line" not in response.json()["error"]["message"]

    def test_rate_limit_store_failure_fails_closed(self, alice_client, monkeypatch):
        from apps.security.services import security_service

        def broken(*args, **kwargs):
            raise RuntimeError("base indisponible")

        monkeypatch.setattr(security_service, "active_rate_limit_rule", broken)
        assert alice_client.get("/api/client/accounts").status_code == 503
