from datetime import timedelta
from decimal import Decimal

import pytest
from django.utils import timezone

from apps.accounts.models import Account
from apps.core.enums import TransactionStatus, VerificationStatus
from apps.security.models import Incident, Verification

from .conftest import transfer


@pytest.fixture
def pending_verification(alice, bob, alice_client, fake_ai, monkeypatch):
    from apps.security.services import verification_service

    monkeypatch.setattr(verification_service, "_generate_code", lambda: "123456")
    fake_ai.decision, fake_ai.risk_level, fake_ai.risk_score = "VERIFY", "MEDIUM", Decimal("45")
    response = transfer(alice_client, alice[1], bob[1], "700.00")
    assert response.status_code == 202
    assert response.data["status"] == TransactionStatus.PENDING_VERIFICATION
    assert response.data["pending_verification_id"]
    return response.data


def respond(client, verification_id, decision, code=None):
    body = {"decision": decision, **({"code": code} if code else {})}
    return client.post(f"/api/client/verifications/{verification_id}/respond", body, format="json")


def test_verify_then_confirm_settles(pending_verification, alice, bob, alice_client, fake_ai):
    vid = pending_verification["pending_verification_id"]
    listed = alice_client.get("/api/client/verifications?status=PENDING")
    assert listed.data["results"][0]["id"] == vid

    wrong = respond(alice_client, vid, "CONFIRM", "000000")
    assert wrong.status_code == 422
    assert wrong.data["error"]["code"] == "INVALID_CODE"
    assert wrong.data["error"]["details"]["remaining_attempts"] == 2

    ok = respond(alice_client, vid, "CONFIRM", "123456")
    assert ok.status_code == 200, ok.content
    assert ok.data["status"] == VerificationStatus.CONFIRMED
    assert ok.data["transaction_status"] == TransactionStatus.COMPLETED
    assert Account.objects.get(pk=alice[1].pk).balance == Decimal("9300.00")

    events = [p for kind, p in fake_ai.events if kind == "client-response"]
    assert events[-1]["response"] == "CONFIRMED"
    assert "code" not in events[-1]


def test_deny_rejects_and_opens_incident(pending_verification, alice, alice_client, fake_ai):
    vid = pending_verification["pending_verification_id"]
    response = respond(alice_client, vid, "DENY")
    assert response.data["status"] == VerificationStatus.DENIED
    assert response.data["transaction_status"] == TransactionStatus.REJECTED
    assert Incident.objects.filter(transaction_id=pending_verification["id"], risk_level="HIGH").exists()
    assert Account.objects.get(pk=alice[1].pk).balance == Decimal("10000.00")
    assert [p["response"] for k, p in fake_ai.events if k == "client-response"] == ["DENIED"]


def test_max_attempts_suspends_transaction(pending_verification, alice_client):
    vid = pending_verification["pending_verification_id"]
    for _ in range(2):
        respond(alice_client, vid, "CONFIRM", "999999")
    last = respond(alice_client, vid, "CONFIRM", "999999")
    assert last.data["error"]["code"] == "VERIFICATION_FAILED"
    assert Verification.objects.get(pk=vid).status == VerificationStatus.DENIED
    from apps.transactions.models import Transaction

    assert Transaction.objects.get(pk=pending_verification["id"]).status == TransactionStatus.SUSPENDED


def test_expired_verification(pending_verification, alice_client):
    vid = pending_verification["pending_verification_id"]
    Verification.objects.filter(pk=vid).update(expires_at=timezone.now() - timedelta(seconds=1))
    response = respond(alice_client, vid, "CONFIRM", "123456")
    assert response.data["error"]["code"] == "VERIFICATION_EXPIRED"
    assert Verification.objects.get(pk=vid).status == VerificationStatus.EXPIRED
    from apps.transactions.models import Transaction

    assert Transaction.objects.get(pk=pending_verification["id"]).status == TransactionStatus.REJECTED


def test_other_client_cannot_answer(pending_verification, bob):
    from .conftest import client_for

    response = respond(client_for("bob"), pending_verification["pending_verification_id"], "DENY")
    assert response.status_code == 404
