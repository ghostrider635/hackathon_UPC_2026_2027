"""
Contrat backend ↔ frontend RawSecure (frontend/docs/API_CONTRACT_FRONTEND.md).

Chaque réponse est confrontée aux champs, types et énumérations des schémas Zod du frontend
(`frontend/src/features/*/infrastructure/dto/*.dto.ts`) : une dérive casserait l'écran
(`INVALID_RESPONSE`) au lieu d'afficher des données.
"""
from datetime import timedelta
from decimal import Decimal

import pytest
from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.utils import timezone
from rest_framework.test import APIClient

from apps.accounts.models import Account, BankSession, Beneficiary, Merchant
from apps.core.enums import TransactionStatus
from apps.notifications.models import Notification
from apps.transactions.models import Transaction

from .conftest import PASSWORD, client_for, ensure_beneficiary, login, make_customer, transfer

TX_STATUSES = {"PENDING_ANALYSIS", "APPROVED", "EXECUTED", "SUSPENDED", "REJECTED", "PENDING_VERIFICATION"}
RISK = {"LOW", "MEDIUM", "HIGH", "CRITICAL"}
STR, OPT = str, (str, type(None))


def check(obj: dict, spec: dict, context: str) -> None:
    """spec : champ -> type(s) attendu(s) ou ensemble de valeurs autorisées."""
    for field, expected in spec.items():
        assert field in obj, f"{context} : champ « {field} » manquant"
        value = obj[field]
        if isinstance(expected, set):
            assert value in expected, f"{context}.{field} = {value!r} hors énumération"
        else:
            assert isinstance(value, expected), f"{context}.{field} = {value!r} (type {type(value).__name__})"


USER = {"id": STR, "full_name": STR, "email": STR, "username": STR, "role": {"CLIENT", "ADMIN"},
        "status": {"ACTIVE", "DISABLED"}, "country": OPT, "city": OPT}
ACCOUNT = {"id": STR, "account_number": STR, "label": OPT, "balance": STR, "currency": {"USD", "CDF"},
           "status": {"ACTIVE", "RESTRICTED", "BLOCKED"}, "risk_level": RISK, "updated_at": STR}
TX = {"id": STR, "account_id": STR, "account_number": OPT, "beneficiary_id": OPT, "counterparty": OPT,
      "description": OPT, "amount": STR, "currency": {"USD", "CDF"}, "transaction_type": {"TRANSFER", "PAYMENT"},
      "channel": STR, "direction": {"DEBIT", "CREDIT"}, "status": TX_STATUSES, "risk_level": RISK | {None},
      "ai_decision": {"ALLOW", "VERIFY", "SUSPEND", "REJECT", None}, "ai_reason": OPT, "incident_id": OPT,
      "fraud_confirmed": bool, "holder_name": OPT, "created_at": STR, "updated_at": STR}
BENEFICIARY = {"id": STR, "alias": STR, "account_number": STR, "holder_name": STR, "currency": {"USD", "CDF"},
               "status": {"ACTIVE", "INACTIVE"}, "created_at": STR}
SESSION = {"id": STR, "ip_address": OPT, "device_id": OPT, "device_label": OPT, "country": OPT,
           "status": {"ACTIVE", "REVOKED", "EXPIRED"}, "created_at": STR, "expires_at": STR, "revoked_at": OPT,
           "current": bool}
NOTIFICATION = {"id": STR, "title": STR, "message": STR, "is_read": bool, "created_at": STR,
                "type": {"INFO", "SECURITY", "TRANSACTION", "VERIFICATION", "ADMIN", "ESCALATION"}}
INCIDENT = {"id": STR, "user_id": OPT, "transaction_id": OPT, "session_id": OPT, "incident_type": STR,
            "severity": RISK, "status": {"OPEN", "INVESTIGATING", "CONTAINED", "RESOLVED", "ESCALATED"},
            "ai_reason": OPT, "created_at": STR, "resolved_at": OPT, "user_name": OPT, "actions_count": int}
ACTION = {"id": STR, "incident_id": STR, "agent_name": STR, "action_type": STR, "target_type": STR,
          "target_id": STR, "reason": OPT, "status": {"PENDING", "SUCCESS", "FAILED"}, "verified": bool,
          "message": OPT, "error_code": OPT, "created_at": STR, "verified_at": OPT}
DECISION = {"id": STR, "created_at": STR, "agent": STR, "incident_id": OPT,
            "subject_type": {"TRANSACTION", "SECURITY_EVENT", "ACTION_RESULT", "CLIENT_RESPONSE"},
            "subject_id": STR, "decision": {"ALLOW", "VERIFY", "SUSPEND", "REJECT", "CONTAIN", "MONITOR", "ADAPT",
                                            "ESCALATE"},
            "threat_type": OPT, "risk_level": RISK, "reason": STR, "recommended_actions": list, "results": list}


# --------------------------------------------------------------------------- #
# Authentification
# --------------------------------------------------------------------------- #
class TestAuth:
    def test_login_shape_and_roles(self, alice, admin_client):
        response = login(APIClient(REMOTE_ADDR="10.3.3.3"), "alice")
        assert response.status_code == 200
        body = response.json()
        assert len(body["token"]) >= 16 and body["session_id"] and body["expires_at"]
        check(body["user"], USER, "login.user")
        assert body["user"]["role"] == "CLIENT" and body["user"]["id"] == "CUS-A"
        assert admin_client.get("/api/auth/me").json()["role"] == "ADMIN"

    def test_bad_credentials_401_with_frontend_error_shape(self, alice):
        response = login(APIClient(REMOTE_ADDR="10.3.3.4"), "alice", "faux")
        assert response.status_code == 401
        body = response.json()
        assert body["detail"] and body["code"] == "AUTHENTICATION_FAILED"  # lu par http-client.ts
        assert body["error"]["code"] == body["code"]

    def test_register_opens_zero_balance_account(self):
        body = {"full_name": "Jean-Pierre Lumbala", "email": "JP@Example.cd", "username": "jplumbala",
                "password": "Un-Mot-De-Passe-Solide-2026"}
        response = APIClient(REMOTE_ADDR="10.3.3.5").post("/api/auth/register", body, format="json")
        assert response.status_code == 201, response.content
        check(response.json(), USER, "register")
        assert response.json()["email"] == "jp@example.cd"
        account = Account.objects.get(customer__user__username="jplumbala")
        assert account.balance == Decimal("0.00") and account.account_number.startswith("RS-CD-")
        duplicate = APIClient(REMOTE_ADDR="10.3.3.6").post("/api/auth/register", body, format="json")
        assert duplicate.status_code == 409

    def test_register_rejects_weak_password_and_unknown_fields(self):
        client = APIClient(REMOTE_ADDR="10.3.3.7")
        weak = {"full_name": "Test Faible", "email": "t@example.cd", "username": "tfaible", "password": "12345678"}
        assert client.post("/api/auth/register", weak, format="json").status_code == 400
        escalation = {**weak, "password": "Un-Mot-De-Passe-Solide-2026", "role": "ADMIN"}
        assert client.post("/api/auth/register", escalation, format="json").status_code == 400

    def test_register_can_be_disabled(self, settings):
        settings.SELF_REGISTRATION_ENABLED = False
        body = {"full_name": "Test Off", "email": "off@example.cd", "username": "toff",
                "password": "Un-Mot-De-Passe-Solide-2026"}
        assert APIClient().post("/api/auth/register", body, format="json").status_code == 403

    def test_revoked_and_expired_sessions_have_precise_codes(self, alice, alice_client):
        assert alice_client.post(f"/api/client/sessions/{alice_client.session_id}/revoke").status_code == 200
        response = alice_client.get("/api/auth/me")
        assert response.status_code == 401 and response.json()["code"] == "SESSION_REVOKED"

        other = client_for("alice", ip="10.0.0.13")
        BankSession.objects.filter(pk=other.session_id).update(expires_at=timezone.now() - timedelta(minutes=1))
        response = other.get("/api/auth/me")
        assert response.status_code == 401 and response.json()["code"] == "SESSION_EXPIRED"

    def test_logout(self, alice_client):
        assert alice_client.post("/api/auth/logout").status_code == 204
        assert alice_client.get("/api/auth/me").json()["code"] == "SESSION_REVOKED"


# --------------------------------------------------------------------------- #
# Espace client
# --------------------------------------------------------------------------- #
class TestClient:
    def test_accounts(self, alice, alice_client):
        accounts = alice_client.get("/api/client/accounts").json()
        check(accounts[0], ACCOUNT, "account")
        assert accounts[0]["balance"] == "10000.00" and accounts[0]["risk_level"] == "LOW"
        Account.objects.filter(pk=alice[1].pk).update(status="RESTRICTED")
        assert alice_client.get("/api/client/accounts").json()[0]["risk_level"] == "HIGH"

    def test_transactions_page_filters_and_search(self, alice, bob, alice_client, fake_ai):
        transfer(alice_client, alice[1], bob[1], "10.00", description="Loyer mars")
        fake_ai.decision, fake_ai.risk_level = "SUSPEND", "HIGH"
        transfer(alice_client, alice[1], bob[1], "20.00")
        page = alice_client.get("/api/client/transactions?page=1&page_size=10").json()
        assert page["total"] == 2 and page["page"] == 1 and page["page_size"] == 10
        for item in page["items"]:
            check(item, TX, "transaction")
        executed = alice_client.get("/api/client/transactions?status=EXECUTED").json()
        assert [t["description"] for t in executed["items"]] == ["Loyer mars"]
        assert alice_client.get("/api/client/transactions?search=loyer").json()["total"] == 1
        assert alice_client.get("/api/client/transactions?type=PAYMENT").json()["total"] == 0
        assert alice_client.get("/api/client/transactions?status=COMPLETED").status_code == 400

    def test_transfer_requires_owned_active_beneficiary(self, alice, bob, alice_client):
        beneficiary = ensure_beneficiary(alice[0], bob[1])
        Beneficiary.objects.filter(pk=beneficiary.pk).update(status="INACTIVE")
        body = {"account_id": str(alice[1].pk), "beneficiary_id": str(beneficiary.pk), "amount": "5.00",
                "currency": "USD"}
        response = alice_client.post("/api/client/transfers", body, format="json", HTTP_IDEMPOTENCY_KEY="k-inactive-1")
        assert response.status_code == 404

    def test_transfer_response_matches_contract(self, alice, bob, alice_client):
        response = transfer(alice_client, alice[1], bob[1], "12.34", description="Test")
        check(response.json(), TX, "transfer")
        assert response.json()["beneficiary_id"] and response.json()["holder_name"] == "Bob"

    def test_recover_transfer_after_timeout_is_scoped_to_initiator(self, alice, bob, alice_client):
        key = "WEB-recover-0001"
        created = transfer(alice_client, alice[1], bob[1], "5.00", key=key)
        recovered = alice_client.get("/api/client/transactions/recover", HTTP_IDEMPOTENCY_KEY=key)
        assert recovered.status_code == 200
        check(recovered.json(), TX, "recover")
        assert recovered.json()["id"] == created.json()["id"]
        # API1 : la clé d'idempotence d'autrui ne révèle rien
        bob_client = client_for("bob", ip="10.0.0.20")
        assert bob_client.get("/api/client/transactions/recover", HTTP_IDEMPOTENCY_KEY=key).json() is None
        assert alice_client.get("/api/client/transactions/recover").status_code == 422

    def test_payment_to_referenced_merchant(self, alice, alice_client, fake_ai):
        _, shop = make_customer("snel", "MER-SNEL", "RS-CD-1099-999999-USD", balance="0.00")
        Merchant.objects.create(code="SNEL", name="SNEL – facture électricité", account=shop)
        body = {"account_id": str(alice[1].pk), "merchant": "SNEL – facture électricité", "reference": "FAC-2026-12",
                "amount": "45.00", "currency": "USD"}
        response = alice_client.post("/api/client/payments", body, format="json", HTTP_IDEMPOTENCY_KEY="pay-0001-x")
        assert response.status_code == 200, response.content
        check(response.json(), TX, "payment")
        assert response.json()["transaction_type"] == "PAYMENT" and response.json()["status"] == "EXECUTED"
        assert response.json()["counterparty"] == "SNEL – facture électricité"
        assert fake_ai.fraud_payloads[-1]["type"] == "PAYMENT"  # même analyse IA qu'un virement
        assert Account.objects.get(pk=shop.pk).balance == Decimal("45.00")

    def test_payment_to_unknown_merchant_is_404(self, alice, alice_client):
        body = {"account_id": str(alice[1].pk), "merchant": "Inconnu SARL", "reference": None, "amount": "5.00",
                "currency": "USD"}
        response = alice_client.post("/api/client/payments", body, format="json", HTTP_IDEMPOTENCY_KEY="pay-0002-x")
        assert response.status_code == 404
        assert not Transaction.objects.exists()

    def test_beneficiaries_add_and_list(self, alice, bob, alice_client, fake_ai):
        response = alice_client.post("/api/client/beneficiaries",
                                     {"account_number": bob[1].account_number.lower(), "alias": "Bob"}, format="json")
        assert response.status_code == 201, response.content
        check(response.json(), BENEFICIARY, "beneficiary")
        listed = alice_client.get("/api/client/beneficiaries").json()
        assert [b["alias"] for b in listed] == ["Bob"]
        again = alice_client.post("/api/client/beneficiaries",
                                  {"account_number": bob[1].account_number, "alias": "Bob"}, format="json")
        assert again.status_code == 409
        myself = alice_client.post("/api/client/beneficiaries",
                                   {"account_number": alice[1].account_number, "alias": "Moi"}, format="json")
        assert myself.status_code == 422
        assert any(p["event_type"] == "BENEFICIARY_ADDED" for p in fake_ai.cyber_payloads)

    def test_beneficiary_alias_markup_rejected(self, alice, bob, alice_client):
        response = alice_client.post("/api/client/beneficiaries",
                                     {"account_number": bob[1].account_number, "alias": "<b>x</b>"}, format="json")
        assert response.status_code == 400

    def test_notifications_read_and_read_all(self, alice, alice_client):
        for i in range(2):
            Notification.objects.create(recipient_type="CLIENT", customer=alice[0], title=f"T{i}", message="m",
                                        related_type="VERIFICATION")
        items = alice_client.get("/api/client/notifications").json()
        check(items[0], NOTIFICATION, "notification")
        assert items[0]["type"] == "VERIFICATION"
        assert alice_client.post(f"/api/client/notifications/{items[0]['id']}/read").status_code == 200
        assert alice_client.post("/api/client/notifications/read-all").status_code == 200
        assert all(n["is_read"] for n in alice_client.get("/api/client/notifications").json())

    def test_sessions_mark_current(self, alice, alice_client):
        client_for("alice", ip="10.0.0.14")
        sessions = alice_client.get("/api/client/sessions").json()
        assert len(sessions) == 2
        for item in sessions:
            check(item, SESSION, "session")
        assert [x["current"] for x in sessions if x["id"] == alice_client.session_id] == [True]

    def test_system_status(self, alice_client, fake_ai):
        body = alice_client.get("/api/system/status").json()
        assert body["bank"] == "OK" and body["ai_engine"]["available"] is True
        assert isinstance(body["ai_engine"]["latency_ms"], int)


class TestAIDown:
    def test_status_banner_and_no_debit(self, alice, bob, alice_client, fake_ai):
        fake_ai.available = False
        assert alice_client.get("/api/system/status").json()["ai_engine"]["available"] is False
        response = transfer(alice_client, alice[1], bob[1], "50.00")
        assert response.status_code == 200 and response.json()["status"] == "PENDING_ANALYSIS"
        assert Account.objects.get(pk=alice[1].pk).balance == Decimal("10000.00")


# --------------------------------------------------------------------------- #
# Back-office
# --------------------------------------------------------------------------- #
class TestAdmin:
    def test_stats_and_charts(self, alice, bob, alice_client, admin_client, fake_ai):
        transfer(alice_client, alice[1], bob[1], "10.00")
        fake_ai.decision, fake_ai.risk_level = "REJECT", "CRITICAL"
        transfer(alice_client, alice[1], bob[1], "900.00")
        stats = admin_client.get("/api/admin/stats").json()
        assert stats["transactions_total"] == 2 and stats["transactions_authorized"] == 1
        assert stats["transactions_rejected"] == 1 and stats["protected_funds_usd"] == "900.00"
        assert all(isinstance(v, int) and v >= 0 for k, v in stats.items() if k != "protected_funds_usd")
        charts = admin_client.get("/api/admin/charts?days=7").json()
        assert len(charts["transactions_by_day"]) == 7 and charts["transactions_by_day"][-1]["executed"] == 1
        assert {r["risk_level"] for r in charts["risk_distribution"]} == RISK
        assert charts["protected_funds"][-1]["amount_usd"] == "900.00"
        assert admin_client.get("/api/admin/charts?days=1000").status_code == 400

    def test_ai_health(self, admin_client):
        body = admin_client.get("/api/admin/ai-health").json()
        assert body["available"] is True and "url" in body and "last_error" in body

    def test_admin_routes_forbidden_to_client(self, alice_client):
        for path in ("/api/admin/stats", "/api/admin/feed", "/api/admin/incidents", "/api/admin/actions"):
            assert alice_client.get(path).status_code == 403

    def test_intervene_permissions_and_conflict(self, alice, bob, alice_client, admin_client, analyst_client, fake_ai):
        fake_ai.available = False
        tx = transfer(alice_client, alice[1], bob[1], "30.00").json()
        body = {"decision": "APPROVE", "reason": "Vérifié par téléphone"}
        assert analyst_client.post(f"/api/admin/transactions/{tx['id']}/intervene", body, format="json").status_code == 403
        assert admin_client.post(f"/api/admin/transactions/{tx['id']}/intervene",
                                 {"decision": "APPROVE"}, format="json").status_code == 400  # motif obligatoire
        fake_ai.available = True
        retried = admin_client.post(f"/api/admin/transactions/{tx['id']}/intervene",
                                    {"decision": "RETRY_ANALYSIS", "reason": "IA rétablie"}, format="json")
        assert retried.status_code == 200 and retried.json()["status"] == "EXECUTED"
        conflict = admin_client.post(f"/api/admin/transactions/{tx['id']}/intervene", body, format="json")
        assert conflict.status_code == 409
        assert admin_client.post("/api/admin/transactions/TX-INCONNUE/intervene", body, format="json").status_code == 404

    def test_incidents_detail_resolve_actions_feed(self, alice, bob, alice_client, admin_client, analyst_client,
                                                   service_client, fake_ai):
        from .conftest import execute_action

        fake_ai.decision, fake_ai.risk_level = "SUSPEND", "HIGH"
        tx = transfer(alice_client, alice[1], bob[1], "500.00").json()
        incidents = admin_client.get("/api/admin/incidents?status=OPEN").json()
        assert len(incidents) == 1
        check(incidents[0], INCIDENT, "incident")
        ref = incidents[0]["id"]
        execute_action(service_client, "MONITOR_ACCOUNT", "ACCOUNT", alice[1].pk, incident_id=ref)

        detail = admin_client.get(f"/api/admin/incidents/{ref}").json()
        check(detail["incident"], INCIDENT, "incident.detail")
        assert detail["transaction"]["id"] == tx["id"] and detail["transaction"]["status"] == "SUSPENDED"
        for decision in detail["decisions"]:
            check(decision, DECISION, "decision")
        for action in detail["actions"]:
            check(action, ACTION, "action")

        actions = admin_client.get("/api/admin/actions?limit=10").json()
        check(actions[0], ACTION, "actions")
        feed = admin_client.get("/api/admin/feed?limit=10").json()
        assert any(d["subject_id"] == tx["id"] and d["decision"] == "SUSPEND" for d in feed)
        for decision in feed:
            check(decision, DECISION, "feed")

        assert analyst_client.post(f"/api/admin/incidents/{ref}/resolve").status_code == 403
        resolved = admin_client.post(f"/api/admin/incidents/{ref}/resolve").json()
        assert resolved["status"] == "RESOLVED" and resolved["resolved_at"]
        assert admin_client.get("/api/admin/incidents/INC-NOPE").status_code == 404

    def test_admin_transactions_page(self, alice, bob, alice_client, admin_client):
        transfer(alice_client, alice[1], bob[1], "10.00")
        page = admin_client.get("/api/admin/transactions?page=1&page_size=5").json()
        assert page["total"] == 1
        check(page["items"][0], TX, "admin.transaction")


# --------------------------------------------------------------------------- #
# Transverse : CORS, Retry-After, démonstration
# --------------------------------------------------------------------------- #
class TestCrossCutting:
    def test_cors_exposes_retry_after(self, settings):
        response = APIClient().options("/api/auth/login", HTTP_ORIGIN=settings.CORS_ALLOWED_ORIGINS[0],
                                       HTTP_ACCESS_CONTROL_REQUEST_METHOD="POST",
                                       HTTP_ACCESS_CONTROL_REQUEST_HEADERS="authorization,idempotency-key,x-device-id")
        allowed = response["Access-Control-Allow-Headers"].lower()
        assert all(h in allowed for h in ("authorization", "idempotency-key", "x-device-id"))
        response = APIClient().get("/health", HTTP_ORIGIN=settings.CORS_ALLOWED_ORIGINS[0])
        assert "retry-after" in response["Access-Control-Expose-Headers"].lower()

    def test_rate_limit_sends_retry_after(self, alice, settings):
        settings.API_THROTTLE_RATES = {**settings.API_THROTTLE_RATES, "login": "1/minute"}
        client = APIClient(REMOTE_ADDR="10.8.8.8")
        login(client, "alice", "faux")
        response = login(client, "alice", "faux")
        assert response.status_code == 429 and int(response["Retry-After"]) > 0

    def test_demo_routes_absent_without_demo_mode(self, alice_client):
        assert alice_client.post("/api/demo/reset").status_code == 404


@pytest.mark.django_db
class TestDemo:
    @pytest.fixture(autouse=True)
    def demo(self, settings):
        settings.DEMO_MODE = True
        call_command("seed_demo", password=PASSWORD, admin_password=PASSWORD, stdout=open("nul", "w")
                     if __import__("os").name == "nt" else open("/dev/null", "w"))
        return client_for("admin", ip="10.0.0.50")

    def test_seed_matches_frontend_formats(self):
        import re

        numbers = Account.objects.values_list("account_number", flat=True)
        assert numbers and all(re.fullmatch(r"RS-CD-\d{4}-\d{6}-(USD|CDF)", n) for n in numbers)
        assert Merchant.objects.filter(name="SNEL – facture électricité").exists()
        assert get_user_model().objects.get(username="gmbuyi").customer.full_name == "Grâce Mbuyi"

    @pytest.mark.parametrize("scenario", ["normal", "suspicious", "brute-force", "sql-injection", "adaptive",
                                          "combined", "contest"])
    def test_scenarios_run_real_flows(self, demo, scenario):
        response = demo.post(f"/api/demo/scenarios/{scenario}/run")
        assert response.status_code == 200, response.content
        body = response.json()
        assert body["scenario_id"] == scenario and body["steps"]
        assert all(step["status"] in {"done", "info", "warning"} for step in body["steps"])
        if body["transaction_id"]:
            assert Transaction.objects.filter(reference=body["transaction_id"]).exists()

    @pytest.mark.parametrize("scenario", ["normal", "suspicious", "brute-force", "combined", "contest"])
    def test_resilience_exercise_red_blue_purple(self, demo, scenario):
        response = demo.post(f"/api/demo/exercises/{scenario}/run")
        assert response.status_code == 200, response.content
        body = response.json()
        # Les trois phases sont présentes, chacune avec son récit.
        for phase in ("red_teamer", "blue_teamer", "purple_teamer"):
            assert body[phase]["steps"], phase
            assert all(s["status"] in {"done", "info", "warning"} for s in body[phase]["steps"])
        # Blue n'applique jamais de correctif : seulement de l'observation + des recommandations.
        assert isinstance(body["blue_teamer"]["recommendations"], list)
        # Purple prouve la non-régression : le parcours légitime reste exécuté.
        assert body["purple_teamer"]["legitimate_status"] == "EXECUTED"
        assert Transaction.objects.filter(
            reference=body["purple_teamer"]["legitimate_transaction_id"]).exists()
        # Métriques cohérentes.
        metrics = body["metrics"]
        assert 0 <= metrics["resilience_score"] <= 100
        assert metrics["unauthorized_debit"] is False  # aucun débit risqué ne doit passer
        assert metrics["mttd_seconds"] is None or metrics["mttd_seconds"] >= 0

    def test_resilience_exercise_unknown_scenario_is_404(self, demo):
        assert demo.post("/api/demo/exercises/does-not-exist/run").status_code == 404

    def test_resilience_exercise_absent_without_demo_mode(self, settings, alice_client):
        settings.DEMO_MODE = False
        assert alice_client.post("/api/demo/exercises/normal/run").status_code == 404

    def test_ai_availability_toggle_and_reset(self, demo):
        assert demo.post("/api/demo/ai-availability", {"available": False}, format="json").json() == {
            "ai_available": False}
        assert demo.get("/api/admin/ai-health").json()["available"] is False
        tx = demo.post("/api/demo/scenarios/normal/run").json()
        assert Transaction.objects.get(reference=tx["transaction_id"]).status == TransactionStatus.PENDING_ANALYSIS
        assert demo.post("/api/demo/reset").status_code == 200
        assert demo.get("/api/admin/ai-health").json()["available"] is True
