"""Tests de non-régression OWASP API Security Top 10 — 2023 (voir docs/SECURITY.md §API)."""
import sys
from decimal import Decimal
from pathlib import Path

import pytest
from django.contrib.auth import get_user_model
from django.contrib.auth.models import Group, Permission
from django.core.checks import run_checks
from rest_framework.test import APIClient

from apps.accounts.models import Account
from apps.ai_integration.services.ai_client import CircuitBreaker, HttpAIClient
from apps.ai_integration.services.contracts import AIContractError, AIUnavailableError, parse_fraud_response
from apps.core.enums import SecurityEventType, TransactionStatus
from apps.notifications.models import Notification
from apps.security.models import Incident, SecurityEvent
from apps.transactions.models import Transaction

from .conftest import PASSWORD, SERVICE_KEY, client_for, login, make_customer, transfer

ROOT = Path(__file__).resolve().parent.parent


def make_account_for(username):
    return Account.objects.get(customer__user__username=username)


def events(event_type):
    return SecurityEvent.objects.filter(event_type=event_type)


@pytest.fixture
def strict_rates(settings):
    """Remet des quotas bas pour un scope donné (les tests utilisent sinon 10000/min)."""
    def _apply(**rates):
        settings.API_THROTTLE_RATES = {**settings.API_THROTTLE_RATES, **rates}
    return _apply


# --------------------------------------------------------------------------- #
# API1 — Broken Object Level Authorization
# --------------------------------------------------------------------------- #
class TestAPI1BOLA:
    def test_transaction_list_is_scoped_to_owner(self, alice, bob, alice_client, fake_ai):
        make_customer("eve", "CUS-E", "ACC-EVE-0001")
        bob_client = client_for("bob")
        fake_ai.decision, fake_ai.risk_level = "SUSPEND", "HIGH"
        hidden = transfer(bob_client, bob[1], make_account_for("eve"), "5.00").data  # Bob -> Ève : invisible pour Alice
        listed = alice_client.get("/api/client/transactions").json()
        assert hidden["id"] not in str(listed)

    def test_received_transfer_hides_sender_security_analysis(self, alice, bob, fake_ai):
        bob_client = client_for("bob")
        fake_ai.risk_level = "MEDIUM"
        sent = transfer(bob_client, bob[1], alice[1], "5.00").data
        alice_view = client_for("alice", ip="10.0.0.11").get("/api/client/transactions").json()["items"]
        credit = next(t for t in alice_view if t["id"] == sent["id"])
        assert credit["direction"] == "CREDIT"
        assert credit["ai_decision"] is None and credit["risk_level"] is None and credit["ai_reason"] is None

    def test_pending_incoming_transfer_not_visible_to_recipient(self, alice, bob, fake_ai):
        fake_ai.available = False
        sent = transfer(client_for("bob"), bob[1], alice[1], "5.00").data
        assert sent["status"] == "PENDING_ANALYSIS"
        assert sent["id"] not in str(client_for("alice", ip="10.0.0.12").get("/api/client/transactions").json())

    def test_cannot_revoke_foreign_session(self, alice, bob, alice_client):
        bob_client = client_for("bob")
        assert alice_client.post(f"/api/client/sessions/{bob_client.session_id}/revoke").status_code == 404
        assert bob_client.get("/api/auth/me").status_code == 200

    def test_cannot_mark_foreign_notification_read(self, alice, bob, alice_client):
        note = Notification.objects.create(recipient_type="CLIENT", customer=bob[0], title="t", message="m")
        assert alice_client.post(f"/api/client/notifications/{note.pk}/read").status_code == 404
        note.refresh_from_db()
        assert note.is_read is False

    def test_cannot_debit_foreign_source_account(self, alice, bob, alice_client):
        response = transfer(alice_client, bob[1], alice[1], "10.00")
        assert response.status_code in (403, 404)
        assert Account.objects.get(pk=bob[1].pk).balance == Decimal("100.00")


# --------------------------------------------------------------------------- #
# API2 — Broken Authentication
# --------------------------------------------------------------------------- #
class TestAPI2Authentication:
    def test_service_key_rotation_accepts_previous_key(self, settings):
        settings.SERVICE_API_KEYS_PREVIOUS = [SERVICE_KEY]
        settings.SERVICE_API_KEY = "new-service-key-9876543210fedcba9876"
        old = APIClient(REMOTE_ADDR="192.168.10.2")
        old.credentials(HTTP_AUTHORIZATION=f"Bearer {SERVICE_KEY}")
        assert old.get("/api/incidents/INC-UNKNOWN").status_code == 404  # authentifié, ressource absente
        settings.SERVICE_API_KEYS_PREVIOUS = []
        assert old.get("/api/incidents/INC-UNKNOWN").status_code == 401

    def test_client_token_is_not_a_service_key(self, alice_client):
        token = alice_client._credentials["HTTP_AUTHORIZATION"]
        service = APIClient(REMOTE_ADDR="192.168.10.2")
        service.credentials(HTTP_AUTHORIZATION=token)
        assert service.post("/api/actions/execute", {}, format="json").status_code == 401


# --------------------------------------------------------------------------- #
# API3 — Broken Object Property Level Authorization
# --------------------------------------------------------------------------- #
class TestAPI3PropertyLevel:
    @pytest.mark.parametrize("extra", [{"status": "COMPLETED"}, {"balance": "999999"}, {"risk_score": 0}])
    def test_mass_assignment_rejected_on_transfer(self, alice, bob, alice_client, extra):
        response = transfer(alice_client, alice[1], bob[1], "5.00", **extra)
        assert response.status_code == 400
        assert not Transaction.objects.exists()

    def test_mass_assignment_rejected_on_login(self, alice):
        response = APIClient().post("/api/auth/login",
                                    {"username": "alice", "password": PASSWORD, "is_staff": True}, format="json")
        assert response.status_code == 400

    def test_client_view_hides_internal_fields(self, alice, alice_client):
        account = alice_client.get("/api/client/accounts").json()
        body = str(account)
        for internal in ("failed_login_count", "token_hash", "ai_raw", "password"):
            assert internal not in body


# --------------------------------------------------------------------------- #
# API4 — Unrestricted Resource Consumption
# --------------------------------------------------------------------------- #
class TestAPI4ResourceConsumption:
    def test_login_throttle(self, alice, strict_rates):
        strict_rates(login="3/minute")
        client = APIClient(REMOTE_ADDR="10.5.5.5")
        codes = [login(client, "nobody", "x").status_code for _ in range(4)]
        assert codes[-1] == 429
        assert events(SecurityEventType.API_THROTTLED).exists()

    def test_transfer_throttle(self, alice, bob, alice_client, strict_rates):
        strict_rates(transfer="2/minute")
        codes = [transfer(alice_client, alice[1], bob[1], "1.00").status_code for _ in range(3)]
        assert codes[:2] == [200, 200] and codes[2] == 429

    def test_admin_heavy_throttle(self, admin_client, strict_rates):
        strict_rates(admin_heavy="1/minute")
        assert admin_client.get("/api/admin/audit/verify").status_code == 200
        assert admin_client.get("/api/admin/integrity").status_code == 429

    def test_page_size_is_bounded(self, alice, alice_client):
        assert alice_client.get("/api/client/transactions?page_size=100000").status_code == 400
        page = alice_client.get("/api/client/transactions?page_size=100").json()
        assert page["page_size"] == 100

    def test_deep_health_not_available_to_public(self, fake_ai):
        before = len(fake_ai.fraud_payloads)
        response = APIClient().get("/health?deep=1")
        assert response.json() == {"status": "ok"} and len(fake_ai.fraud_payloads) == before


# --------------------------------------------------------------------------- #
# API5 — Broken Function Level Authorization
# --------------------------------------------------------------------------- #
class TestAPI5FunctionLevel:
    def test_analyst_reads_but_cannot_write(self, alice, analyst_client):
        assert analyst_client.get("/api/admin/accounts").status_code == 200
        response = analyst_client.post(f"/api/admin/accounts/{alice[1].pk}/status",
                                       {"status": "BLOCKED", "reason": "test"}, format="json")
        assert response.status_code == 403
        assert Account.objects.get(pk=alice[1].pk).status == "ACTIVE"
        assert analyst_client.post("/api/admin/outbox/flush").status_code == 403

    def test_operator_with_permission_can_change_status(self, alice):
        user = get_user_model().objects.create_user(username="ope", password=PASSWORD, is_staff=True)
        group = Group.objects.create(name="ops")
        group.permissions.add(Permission.objects.get(codename="change_account_status"))
        user.groups.add(group)
        ope = client_for("ope", ip="10.0.0.97")
        response = ope.post(f"/api/admin/accounts/{alice[1].pk}/status",
                            {"status": "RESTRICTED", "reason": "contrôle"}, format="json")
        assert response.status_code == 200
        # …mais pas les autres fonctions
        assert ope.post("/api/admin/outbox/flush").status_code == 403

    def test_client_and_service_cannot_reach_admin_functions(self, alice, alice_client, service_client):
        url = f"/api/admin/accounts/{alice[1].pk}/status"
        assert alice_client.post(url, {"status": "ACTIVE", "reason": "x"}, format="json").status_code in (401, 403)
        assert service_client.post(url, {"status": "ACTIVE", "reason": "x"}, format="json").status_code in (401, 403)


# --------------------------------------------------------------------------- #
# API6 — Unrestricted Access to Sensitive Business Flows
# --------------------------------------------------------------------------- #
class TestAPI6BusinessFlows:
    def test_beneficiary_enumeration_is_blocked(self, alice, bob, alice_client, settings):
        settings.BENEFICIARY_LOOKUP_MAX_FAILURES = 3
        for i in range(3):
            response = alice_client.post("/api/client/beneficiaries",
                                         {"account_number": f"RS-CD-9999-00000{i}-USD", "alias": "Test"}, format="json")
            assert response.status_code == 404
        # même un numéro valide est refusé tant que la fenêtre court
        response = alice_client.post("/api/client/beneficiaries",
                                     {"account_number": bob[1].account_number, "alias": "Bob"}, format="json")
        assert response.status_code == 429 and int(response["Retry-After"]) > 0
        assert events(SecurityEventType.BENEFICIARY_ENUMERATION).exists()

    def test_ai_allow_never_bypasses_balance(self, alice, bob, fake_ai):
        bob_client = client_for("bob")
        fake_ai.decision = "ALLOW"
        response = transfer(bob_client, bob[1], alice[1], "5000.00")
        assert response.status_code in (400, 409, 422)
        assert Account.objects.get(pk=bob[1].pk).balance == Decimal("100.00")


# --------------------------------------------------------------------------- #
# API7 — Server Side Request Forgery
# --------------------------------------------------------------------------- #
class TestAPI7SSRF:
    @pytest.mark.parametrize("url", ["file:///etc/passwd", "gopher://x", "http://user:pw@ai.local",
                                     "http://ai.local/?redirect=http://evil", "ai.local:5001"])
    def test_ai_base_url_is_validated(self, settings, url):
        settings.AI_BASE_URL = url
        assert "syanbank.E007" in {i.id for i in run_checks(tags=["syanbank"])}

    def test_no_client_supplied_url_is_ever_fetched(self):
        # Aucune entrée client n'accepte d'URL : toutes les routes sont listées dans l'inventaire
        inventory = (ROOT / "docs" / "API_INVENTORY.md").read_text(encoding="utf-8").lower()
        assert "webhook" not in inventory and "callback_url" not in inventory


# --------------------------------------------------------------------------- #
# API8 — Security Misconfiguration
# --------------------------------------------------------------------------- #
class TestAPI8Misconfiguration:
    def test_public_health_is_minimal(self):
        response = APIClient().get("/health")
        assert response.json() == {"status": "ok"}

    def test_cors_wildcard_is_an_error(self, settings):
        settings.CORS_ALLOWED_ORIGINS = ["*"]
        assert "syanbank.E008" in {i.id for i in run_checks(tags=["syanbank"])}

    def test_only_json_is_accepted_and_returned(self, alice_client):
        response = alice_client.post("/api/client/transfers", "a=1", content_type="application/x-www-form-urlencoded",
                                     HTTP_IDEMPOTENCY_KEY="key-form-0001")
        assert response.status_code == 415
        assert response["Content-Type"].startswith("application/json")

    def test_trace_and_unlisted_methods_rejected(self, alice_client):
        assert alice_client.delete("/api/client/accounts").status_code == 405


# --------------------------------------------------------------------------- #
# API9 — Improper Inventory Management
# --------------------------------------------------------------------------- #
class TestAPI9Inventory:
    def _inventory(self):
        sys.path.insert(0, str(ROOT / "tools"))
        import api_inventory

        return api_inventory

    def test_committed_inventory_matches_routes(self):
        tool = self._inventory()
        committed = (ROOT / "docs" / "API_INVENTORY.md").read_text(encoding="utf-8")
        assert committed == tool.render(tool.collect()), "lancer python tools/api_inventory.py"

    def test_every_route_declares_authentication_explicitly(self):
        rows = self._inventory().collect()
        assert rows and all(r["auth"] for r in rows if r["route"] != "/api/auth/login"), \
            [r["route"] for r in rows if not r["auth"]]

    def test_every_response_carries_api_version(self, alice_client):
        assert alice_client.get("/api/auth/me")["X-API-Version"] == "1"
        assert APIClient().get("/nope")["X-API-Version"] == "1"


# --------------------------------------------------------------------------- #
# API10 — Unsafe Consumption of APIs
# --------------------------------------------------------------------------- #
class _Response:
    def __init__(self, status=200, body=b"{}", content_type="application/json"):
        self.status_code, self.content, self.headers = status, body, {"Content-Type": content_type}

    def json(self):
        import json

        return json.loads(self.content)


class TestAPI10UnsafeConsumption:
    VALID = {"analysis_id": "an-1", "decision": "ALLOW", "risk_score": 10, "risk_level": "LOW"}

    def test_malformed_analysis_id_rejected(self):
        with pytest.raises(AIContractError):
            parse_fraud_response({**self.VALID, "analysis_id": "../../etc'; DROP"})

    def test_reasons_are_sanitized_and_bounded(self):
        result = parse_fraud_response({**self.VALID, "reasons": ["<script>x</script>\x1b[31m\u202e" + "a" * 500]})
        reason = result.reasons[0]
        assert "<" not in reason and "\x1b" not in reason and "\u202e" not in reason and len(reason) <= 120

    def test_non_json_content_type_rejected(self, monkeypatch, settings):
        settings.AI_CIRCUIT_FAILURE_THRESHOLD = 0
        client = HttpAIClient("https://ai.local", "k", 1, 1)
        monkeypatch.setattr(client.session, "request", lambda *a, **k: _Response(body=b"<html/>",
                                                                                 content_type="text/html"))
        with pytest.raises(AIContractError):
            client.health()

    def test_circuit_breaker_opens_then_recovers(self, monkeypatch, settings):
        settings.AI_CIRCUIT_FAILURE_THRESHOLD, settings.AI_CIRCUIT_OPEN_SECONDS = 2, 30
        client = HttpAIClient("https://ai.local", "k", 1, 1)
        calls = []
        monkeypatch.setattr(client.session, "request", lambda *a, **k: calls.append(1) or _Response(status=503))
        for _ in range(2):
            with pytest.raises(AIUnavailableError):
                client.health()
        with pytest.raises(AIUnavailableError, match="disjoncteur"):
            client.health()
        assert len(calls) == 2  # 3e appel court-circuité : aucune requête réseau
        client.breaker.opened_until = 1  # fenêtre écoulée
        monkeypatch.setattr(client.session, "request", lambda *a, **k: _Response())
        assert client.health() == {}
        assert client.breaker.failures == 0

    def test_breaker_disabled_with_zero_threshold(self):
        breaker = CircuitBreaker(0, 30)
        for _ in range(10):
            breaker.record(success=False)
        breaker.before_call()  # ne lève jamais

    def test_ai_incident_text_is_sanitized(self, service_client):
        response = service_client.post("/api/incidents", {
            "incident_type": "CYBER", "risk_level": "HIGH",
            "title": "Alerte <img src=x onerror=alert(1)>",
            "description": "ligne1\nligne2\x07\u202e",
        }, format="json")
        assert response.status_code == 201, response.content
        incident = Incident.objects.get()
        assert "<" not in incident.title
        assert "\x07" not in incident.description and "\u202e" not in incident.description

    def test_ai_suspend_still_requires_banking_checks(self, alice, bob, alice_client, fake_ai):
        fake_ai.decision, fake_ai.risk_level = "SUSPEND", "HIGH"
        response = transfer(alice_client, alice[1], bob[1], "10.00")
        tx = Transaction.objects.get(reference=response.data["id"])
        assert tx.status == TransactionStatus.SUSPENDED
        assert Account.objects.get(pk=alice[1].pk).balance == Decimal("10000.00")
