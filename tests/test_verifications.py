"""Vérifications client : ré-authentification par mot de passe (parcours du frontend) et code OTP (service)."""
from datetime import timedelta
from decimal import Decimal

import pytest
from django.utils import timezone

from apps.accounts.models import Account
from apps.core.enums import SecurityEventType, TransactionStatus, VerificationStatus
from apps.security.models import Incident, SecurityEvent, Verification
from apps.transactions.models import Transaction

from .conftest import PASSWORD, transfer


@pytest.fixture
def pending_verification(alice, bob, alice_client, fake_ai):
    fake_ai.decision, fake_ai.risk_level, fake_ai.risk_score = "VERIFY", "MEDIUM", Decimal("45")
    response = transfer(alice_client, alice[1], bob[1], "700.00")
    assert response.status_code == 200
    assert response.data["status"] == "PENDING_VERIFICATION"
    listed = alice_client.get("/api/client/verifications").json()
    assert listed[0]["transaction_id"] == response.data["id"]
    return {"id": response.data["id"], "vid": listed[0]["id"]}


def respond(client, verification_id, response, password=PASSWORD):
    body = {"response": response, "password": password}
    return client.post(f"/api/client/verifications/{verification_id}/respond", body, format="json")


def tx_status(reference):
    return Transaction.objects.get(reference=reference).status


def test_listing_matches_frontend_contract(pending_verification, alice_client):
    item = alice_client.get("/api/client/verifications").json()[0]
    assert item["status"] == "PENDING"
    assert item["transaction"]["status"] == "PENDING_VERIFICATION"
    assert item["transaction"]["amount"] == "700.00" and item["transaction"]["transaction_type"] == "TRANSFER"
    assert item["expires_at"] and item["responded_at"] is None


def test_confirm_with_password_settles(pending_verification, alice, bob, alice_client, fake_ai):
    vid = pending_verification["vid"]
    wrong = respond(alice_client, vid, "CONFIRMED", "mauvais-mot-de-passe")
    assert wrong.status_code == 422  # jamais 401 : le frontend déconnecterait le client
    assert wrong.data["code"] == "STEP_UP_FAILED"
    assert wrong.data["error"]["details"]["remaining_attempts"] == 2
    assert SecurityEvent.objects.filter(event_type=SecurityEventType.STEP_UP_FAILED).exists()

    ok = respond(alice_client, vid, "CONFIRMED")
    assert ok.status_code == 200, ok.content
    assert ok.data["status"] == "CONFIRMED"
    assert ok.data["transaction"]["status"] == "EXECUTED"
    assert Account.objects.get(pk=alice[1].pk).balance == Decimal("9300.00")

    events = [p for kind, p in fake_ai.events if kind == "client-response"]
    assert events[-1]["response"] == "CONFIRMED"
    assert "password" not in str(events[-1]) and PASSWORD not in str(events[-1])  # minimisation


def test_deny_rejects_and_opens_incident(pending_verification, alice, alice_client, fake_ai):
    response = respond(alice_client, pending_verification["vid"], "DENIED")
    assert response.data["status"] == "DENIED"
    assert response.data["transaction"]["status"] == "REJECTED"
    assert Incident.objects.filter(transaction__reference=pending_verification["id"], risk_level="HIGH").exists()
    assert Account.objects.get(pk=alice[1].pk).balance == Decimal("10000.00")
    assert [p["response"] for k, p in fake_ai.events if k == "client-response"] == ["DENIED"]


def test_deny_also_requires_identity(pending_verification, alice_client):
    response = respond(alice_client, pending_verification["vid"], "DENIED", "faux")
    assert response.status_code == 422
    assert Verification.objects.get(pk=pending_verification["vid"]).status == VerificationStatus.PENDING


def test_max_attempts_suspends_transaction(pending_verification, alice_client):
    vid = pending_verification["vid"]
    for _ in range(2):
        respond(alice_client, vid, "CONFIRMED", "faux")
    last = respond(alice_client, vid, "CONFIRMED", "faux")
    assert last.data["code"] == "VERIFICATION_FAILED"
    assert Verification.objects.get(pk=vid).status == VerificationStatus.DENIED
    assert tx_status(pending_verification["id"]) == TransactionStatus.SUSPENDED


def test_expired_verification(pending_verification, alice_client):
    vid = pending_verification["vid"]
    Verification.objects.filter(pk=vid).update(expires_at=timezone.now() - timedelta(seconds=1))
    response = respond(alice_client, vid, "CONFIRMED")
    assert response.data["code"] == "VERIFICATION_EXPIRED"
    assert Verification.objects.get(pk=vid).status == VerificationStatus.EXPIRED
    assert tx_status(pending_verification["id"]) == TransactionStatus.REJECTED


def test_other_client_cannot_answer(pending_verification, bob):
    from .conftest import client_for

    response = respond(client_for("bob"), pending_verification["vid"], "DENIED")
    assert response.status_code == 404


def test_otp_code_path_still_supported(pending_verification, alice, monkeypatch):
    """Le service garde la preuve par code OTP (intégrations hors frontend)."""
    from apps.security.services import verification_service

    verification = Verification.objects.get(pk=pending_verification["vid"])
    with pytest.raises(Exception):
        verification_service.respond(verification.pk, user=alice[0].user, decision="CONFIRM", code="000000")
    verification.refresh_from_db()
    assert verification.attempts == 1
