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
    assert tx["status"] == TransactionStatus.PENDING_ANALYSIS

    pending = admin_client.get("/api/admin/transactions?status=PENDING_ANALYSIS")
    assert pending.data["count"] == 1
    approved = admin_client.post(f"/api/admin/transactions/{tx['id']}/approve", {"reason": "IA en panne, vérifié par téléphone"}, format="json")
    assert approved.status_code == 200
    assert approved.data["status"] == TransactionStatus.COMPLETED
    from apps.accounts.models import Account

    assert Account.objects.get(pk=alice[1].pk).balance == Decimal("9960.00")
    assert AuditLog.objects.filter(action="TRANSFER_ADMIN_APPROVED").exists()


def test_admin_reject_and_account_status(alice, bob, alice_client, admin_client, fake_ai):
    fake_ai.available = False
    tx = transfer(alice_client, alice[1], bob[1], "40.00").data
    rejected = admin_client.post(f"/api/admin/transactions/{tx['id']}/reject", {"reason": "Suspect"}, format="json")
    assert rejected.data["status"] == TransactionStatus.REJECTED

    blocked = admin_client.post(f"/api/admin/accounts/{alice[1].pk}/status", {"status": "BLOCKED", "reason": "Fraude"}, format="json")
    assert blocked.data["status"] == "BLOCKED"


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
