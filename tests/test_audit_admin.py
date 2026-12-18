from decimal import Decimal

import pytest
from django.db import connection

from apps.audit.models import AuditLog, ImmutableRecordError
from apps.audit.services import audit_service
from apps.core.enums import TransactionStatus

from .conftest import transfer


def test_audit_chain_detects_tampering(alice, bob, alice_client):
    transfer(alice_client, alice[1], bob[1], "1.00")
    assert audit_service.verify_chain()["valid"] is True
    assert AuditLog.objects.filter(action="TRANSFER_SETTLED").exists()

    target = AuditLog.objects.filter(action="TRANSFER_SETTLED").first()
    with connection.cursor() as cursor:  # falsification directe en base
        cursor.execute("UPDATE audit_logs SET details = %s WHERE id = %s", ['{"amount": "0.01"}', target.id])
    result = audit_service.verify_chain()
    assert result["valid"] is False
    assert result["broken_at_id"] == target.id


def test_audit_is_append_only_via_orm(alice_client):
    entry = AuditLog.objects.first()
    with pytest.raises(ImmutableRecordError):
        AuditLog.objects.filter(pk=entry.pk).update(action="X")
    with pytest.raises(ImmutableRecordError):
        entry.delete()
    entry.action = "X"
    with pytest.raises(ImmutableRecordError):
        entry.save()


def test_admin_endpoints_require_staff(alice_client, admin_client):
    assert alice_client.get("/api/admin/dashboard").status_code == 403
    assert admin_client.get("/api/admin/dashboard").status_code == 200
    assert admin_client.get("/api/admin/audit/verify").data["valid"] is True


def test_admin_approves_when_ai_down(alice, bob, alice_client, admin_client, fake_ai):
    fake_ai.available = False
    tx = transfer(alice_client, alice[1], bob[1], "40.00").data
    assert tx["status"] == "PENDING_ANALYSIS"

    pending = admin_client.get("/api/admin/transactions?status=PENDING_ANALYSIS").json()
    assert pending["total"] == 1 and pending["items"][0]["id"] == tx["id"]
    approved = admin_client.post(f"/api/admin/transactions/{tx['id']}/intervene",
                                 {"decision": "APPROVE", "reason": "IA en panne, vérifié par téléphone"}, format="json")
    assert approved.status_code == 200, approved.content
    assert approved.data["status"] == "EXECUTED"
    from apps.accounts.models import Account

    assert Account.objects.get(pk=alice[1].pk).balance == Decimal("9960.00")
    assert AuditLog.objects.filter(action="TRANSFER_ADMIN_APPROVED").exists()
    again = admin_client.post(f"/api/admin/transactions/{tx['id']}/intervene",
                              {"decision": "APPROVE", "reason": "double clic"}, format="json")
    assert again.status_code == 409  # déjà exécutée : aucune double exécution


def test_admin_reject_and_account_status(alice, bob, alice_client, admin_client, fake_ai):
    from .conftest import tx_of

    fake_ai.available = False
    response = transfer(alice_client, alice[1], bob[1], "40.00")
    rejected = admin_client.post(f"/api/admin/transactions/{response.data['id']}/intervene",
                                 {"decision": "REJECT", "reason": "Suspect"}, format="json")
    assert rejected.data["status"] == "REJECTED"
    assert tx_of(response).status == TransactionStatus.REJECTED

    blocked = admin_client.post(f"/api/admin/accounts/{alice[1].pk}/status", {"status": "BLOCKED", "reason": "Fraude"}, format="json")
    assert blocked.data["status"] == "BLOCKED"


def test_legacy_uuid_approve_route_still_works(alice, bob, alice_client, admin_client, fake_ai):
    from .conftest import tx_of

    fake_ai.available = False
    tx = tx_of(transfer(alice_client, alice[1], bob[1], "40.00"))
    response = admin_client.post(f"/api/admin/transactions/{tx.pk}/approve", {"reason": "ok"}, format="json")
    assert response.status_code == 200
    tx.refresh_from_db()
    assert tx.status == TransactionStatus.COMPLETED


def test_outbox_retries_when_ai_down(alice, service_client, admin_client, fake_ai):
    from apps.ai_integration.models import OutboundEvent

    fake_ai.available = False
    from .conftest import execute_action

    execute_action(service_client, "NOTIFY_ADMIN", "IP", "10.9.9.9")
    event = OutboundEvent.objects.get(event_type="ACTION_RESULT")
    assert event.status == "PENDING" and event.attempts == 1

    fake_ai.available = True
    OutboundEvent.objects.filter(pk=event.pk).update(next_attempt_at=None)
    assert admin_client.post("/api/admin/outbox/flush").data["sent"] >= 1
    event.refresh_from_db()
    assert event.status == "SENT"
