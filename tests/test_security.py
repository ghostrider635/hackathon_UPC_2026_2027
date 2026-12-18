import json

import pytest
from rest_framework.test import APIClient

from apps.ai_integration.services.contracts import AIContractError, parse_fraud_response
from apps.ai_integration.services.payloads import assert_minimized
from apps.core.enums import SecurityEventType
from apps.core.exceptions import SensitiveDataError
from apps.security.models import SecurityEvent

from .conftest import PASSWORD, login, transfer


def test_health():
    response = APIClient().get("/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}  # OWASP API8 : rien d'autre en public


def test_health_details_for_service(service_client):
    response = service_client.get("/health")
    assert response.status_code == 200
    assert response.json()["checks"]["database"] == "up"


def test_login_lockout_and_cyber_events(alice, fake_ai, settings):
    client = APIClient(REMOTE_ADDR="10.1.1.1")
    for _ in range(settings.LOGIN_MAX_ATTEMPTS - 1):
        assert login(client, "alice", "wrong-password").status_code == 401
    locked = login(client, "alice", "wrong-password")
    assert locked.status_code == 423
    assert login(client, "alice", PASSWORD).status_code == 423  # même avec le bon mot de passe

    assert SecurityEvent.objects.filter(event_type=SecurityEventType.LOGIN_FAILED).count() == settings.LOGIN_MAX_ATTEMPTS
    assert SecurityEvent.objects.filter(event_type=SecurityEventType.ACCOUNT_LOCKED).exists()
    dumped = json.dumps(fake_ai.cyber_payloads)
    assert fake_ai.cyber_payloads
    assert "wrong-password" not in dumped and PASSWORD not in dumped and "password" not in dumped


def test_suspicious_input_blocked_and_minimized(fake_ai):
    client = APIClient(REMOTE_ADDR="10.2.2.2")
    response = client.post("/api/auth/login", {"username": "admin' OR '1'='1", "password": "x"}, format="json")
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "SUSPICIOUS_INPUT"
    event = SecurityEvent.objects.get(event_type=SecurityEventType.SUSPICIOUS_INPUT)
    assert event.details["indicators"] == ["SQLI"]
    sent = json.dumps(fake_ai.cyber_payloads)
    assert "1'='1" not in sent and "SQLI" in sent


def test_fraud_payload_is_minimized(alice, bob, alice_client, fake_ai):
    transfer(alice_client, alice[1], bob[1], "5.00")
    payload = fake_ai.fraud_payloads[0]
    assert_minimized(payload)
    assert bob[1].account_number not in json.dumps(payload)  # numéros masqués
    assert payload["amount"] == "5.00"  # montant en chaîne décimale, jamais float


def test_assert_minimized_blocks_secrets():
    for leaked in ({"password": "x"}, {"context": {"otp_code": "1"}}, {"a": [{"session_token": "t"}]}, {"pin": "0000"}):
        with pytest.raises(SensitiveDataError):
            assert_minimized(leaked)


@pytest.mark.parametrize(
    "data",
    [
        {"analysis_id": "a", "decision": "MAYBE", "risk_score": 10, "risk_level": "LOW"},
        {"analysis_id": "a", "decision": "ALLOW", "risk_score": 150, "risk_level": "LOW"},
        {"analysis_id": "a", "decision": "ALLOW", "risk_score": 10, "risk_level": "SEVERE"},
        {"decision": "ALLOW", "risk_score": 10, "risk_level": "LOW"},
        ["not", "a", "dict"],
    ],
)
def test_invalid_ai_contract_is_rejected(data):
    with pytest.raises(AIContractError):
        parse_fraud_response(data)


def test_global_rate_limit(settings, monkeypatch):
    from apps.core.middleware import security as security_middleware

    monkeypatch.setattr(security_middleware.time, "time", lambda: 1_800_000_000.0)  # fenêtre figée
    settings.RATE_LIMIT_PER_MINUTE = 3
    client = APIClient(REMOTE_ADDR="10.3.3.3")
    codes = [client.get("/api/client/me").status_code for _ in range(4)]
    assert codes[:3] == [401, 401, 401]
    assert codes[3] == 429
    assert SecurityEvent.objects.filter(event_type=SecurityEventType.RATE_LIMITED).count() == 1


def test_logout_revokes_session(alice, alice_client):
    assert alice_client.post("/api/auth/logout").status_code == 204
    assert alice_client.get("/api/client/me").status_code == 401
