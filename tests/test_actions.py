from decimal import Decimal

import pytest
from rest_framework.test import APIClient

from apps.accounts.models import Account, BankSession
from apps.actions.models import AgentAction
from apps.core.enums import AccountStatus, SessionStatus, TransactionStatus

from .conftest import client_for, execute_action, transfer


def test_service_auth_required(alice, alice_client):
    anonymous = APIClient(REMOTE_ADDR="10.0.0.5")
    assert execute_action(anonymous, "NOTIFY_ADMIN", "IP", "1.2.3.4").status_code == 401

    wrong = APIClient(REMOTE_ADDR="10.0.0.5")
    wrong.credentials(HTTP_AUTHORIZATION="Bearer not-the-key")
    assert execute_action(wrong, "NOTIFY_ADMIN", "IP", "1.2.3.4").status_code == 401

    # un jeton client ne vaut pas une clé de service
    assert execute_action(alice_client, "NOTIFY_ADMIN", "IP", "1.2.3.4").status_code == 401


def test_revoke_session_is_verified_and_effective(alice, alice_client, service_client, fake_ai):
    response = execute_action(service_client, "REVOKE_SESSION", "SESSION", alice_client.session_id)
    assert response.status_code == 200
    assert response.data["status"] == "SUCCESS"
    assert response.data["verified"] is True
    assert response.data["result_state"]["status"] == SessionStatus.REVOKED
    assert alice_client.get("/api/client/me").status_code == 401  # la session ne fonctionne plus
    assert [p["action_type"] for k, p in fake_ai.events if k == "action-result"] == ["REVOKE_SESSION"]


def test_idempotent_replay_and_conflict(alice, alice_client, service_client):
    first = execute_action(service_client, "REVOKE_SESSION", "SESSION", alice_client.session_id, action_id="act-replay-0001")
    replay = execute_action(service_client, "REVOKE_SESSION", "SESSION", alice_client.session_id, action_id="act-replay-0001")
    assert replay.status_code == 200
    assert replay["Idempotent-Replayed"] == "true"
    assert replay.data == first.data
    assert AgentAction.objects.count() == 1

    conflict = execute_action(service_client, "REVOKE_ALL_SESSIONS", "CUSTOMER", alice[0].pk, action_id="act-replay-0001")
    assert conflict.status_code == 409


def test_policy_denies_wrong_target(alice, service_client):
    response = execute_action(service_client, "RESTRICT_ACCOUNT", "TRANSACTION", "TX-NOPE")
    assert response.data["status"] == "FAILED"
    assert response.data["verified"] is False
    assert response.data["error"]["code"] == "POLICY_DENIED"


def test_policy_whitelist(alice, service_client, settings):
    settings.AI_ACTION_WHITELIST = ["NOTIFY_ADMIN"]
    response = execute_action(service_client, "RESTRICT_ACCOUNT", "ACCOUNT", alice[1].pk)
    assert response.data["error"]["code"] == "POLICY_DENIED"
    assert Account.objects.get(pk=alice[1].pk).status == AccountStatus.ACTIVE


def test_cannot_suspend_completed_transaction(alice, bob, alice_client, service_client):
    tx = transfer(alice_client, alice[1], bob[1], "10.00").data
    assert tx["status"] == TransactionStatus.COMPLETED
    response = execute_action(service_client, "SUSPEND_TRANSACTION", "TRANSACTION", tx["id"])
    assert response.data["status"] == "FAILED"
    assert response.data["verified"] is False
    assert response.data["error"]["code"] == "INVALID_TRANSITION"
    assert response.data["result_state"]["status"] == TransactionStatus.COMPLETED  # état réel


def test_suspend_pending_transaction_blocks_late_ai_decision(alice, bob, alice_client, service_client, fake_ai):
    from apps.transactions.services import transaction_service

    fake_ai.available = False
    tx = transfer(alice_client, alice[1], bob[1], "60.00").data
    response = execute_action(service_client, "SUSPEND_TRANSACTION", "TRANSACTION", tx["reference"])
    assert response.data["status"] == "SUCCESS"
    assert response.data["result_state"]["status"] == TransactionStatus.SUSPENDED

    fake_ai.available = True
    transaction_service.retry_pending_analyses()  # plus rien en PENDING_ANALYSIS
    assert Account.objects.get(pk=alice[1].pk).balance == Decimal("10000.00")


def test_restrict_account_then_transfer_blocked(alice, bob, alice_client, service_client):
    response = execute_action(service_client, "RESTRICT_ACCOUNT", "ACCOUNT", alice[1].account_number)
    assert response.data["status"] == "SUCCESS"
    assert response.data["result_state"]["status"] == AccountStatus.RESTRICTED
    blocked = transfer(alice_client, alice[1], bob[1], "1.00")
    assert blocked.status_code == 422


def test_restrict_never_downgrades_blocked(alice, service_client):
    Account.objects.filter(pk=alice[1].pk).update(status=AccountStatus.BLOCKED)
    response = execute_action(service_client, "RESTRICT_ACCOUNT", "ACCOUNT", alice[1].pk)
    assert response.data["status"] == "SUCCESS"
    assert response.data["result_state"]["status"] == AccountStatus.BLOCKED


def test_rate_limit_ip_is_enforced(alice, service_client):
    response = execute_action(service_client, "RATE_LIMIT_SOURCE", "IP", "10.6.6.6", parameters={"duration_minutes": 5})
    assert response.data["status"] == "SUCCESS"
    attacker = APIClient(REMOTE_ADDR="10.6.6.6")
    assert attacker.post("/api/auth/login", {"username": "alice", "password": "x"}, format="json").status_code == 429


def test_rate_limit_protected_ip_refused(service_client):
    response = execute_action(service_client, "RATE_LIMIT_SOURCE", "IP", "192.168.10.2")
    assert response.data["error"]["code"] == "PROTECTED_TARGET"


def test_rate_limit_duration_bounds(service_client):
    response = execute_action(service_client, "RATE_LIMIT_SOURCE", "IP", "10.6.6.7", parameters={"duration_minutes": 999999})
    assert response.data["error"]["code"] == "INVALID_PARAMETER"


def test_unknown_target_returns_failed(service_client):
    response = execute_action(service_client, "MONITOR_ACCOUNT", "ACCOUNT", "UNKNOWN-ACCOUNT")
    assert response.data["status"] == "FAILED"
    assert response.data["error"]["code"] == "TARGET_NOT_FOUND"


def test_revoke_all_sessions(alice, service_client):
    client_for("alice")
    client_for("alice")
    response = execute_action(service_client, "REVOKE_ALL_SESSIONS", "CUSTOMER", alice[0].customer_ref)
    assert response.data["status"] == "SUCCESS"
    assert response.data["result_state"]["active_sessions"] == 0
    assert not BankSession.objects.filter(status=SessionStatus.ACTIVE).exists()


def test_monitor_and_notify(alice, service_client):
    monitor = execute_action(service_client, "MONITOR_ACCOUNT", "ACCOUNT", alice[1].pk, parameters={"duration_hours": 2})
    assert monitor.data["status"] == "SUCCESS"
    assert monitor.data["result_state"]["monitored"] is True
    notify = execute_action(service_client, "NOTIFY_CLIENT", "CUSTOMER", alice[0].pk, parameters={"message": "Alerte"})
    assert notify.data["status"] == "SUCCESS"


def test_request_verification_on_pending(alice, bob, alice_client, service_client, fake_ai):
    fake_ai.available = False
    tx = transfer(alice_client, alice[1], bob[1], "20.00").data
    response = execute_action(service_client, "REQUEST_VERIFICATION", "TRANSACTION", tx["id"])
    assert response.data["status"] == "SUCCESS"
    assert response.data["result_state"]["status"] == TransactionStatus.PENDING_VERIFICATION


def test_get_action_status(alice, alice_client, service_client):
    execute_action(service_client, "REVOKE_SESSION", "SESSION", alice_client.session_id, action_id="act-lookup-0001")
    response = service_client.get("/api/actions/act-lookup-0001")
    assert response.status_code == 200
    assert response.data["status"] == "SUCCESS"


@pytest.mark.parametrize("bad", [{"action_type": "DROP_DATABASE"}, {"target_type": "PLANET"}, {"action_id": "x"}])
def test_invalid_payload_400(service_client, bad):
    body = {"action_id": "act-invalid-001", "action_type": "NOTIFY_ADMIN", "target_type": "IP",
            "target_id": "1.2.3.4", "reason": "r", **bad}
    assert service_client.post("/api/actions/execute", body, format="json").status_code == 400
