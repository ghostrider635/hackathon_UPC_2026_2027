from decimal import Decimal

import pytest

from apps.accounts.models import Account
from apps.ai_integration.models import AIAnalysis
from apps.core.enums import AccountStatus, TransactionStatus
from apps.notifications.models import Notification
from apps.transactions.models import LedgerEntry, Transaction

from .conftest import transfer


def balances(*accounts):
    return [Account.objects.get(pk=a.pk).balance for a in accounts]


def test_allow_settles_with_double_entry(alice, bob, alice_client, fake_ai):
    _, src = alice
    _, dst = bob
    response = transfer(alice_client, src, dst, "250.50")

    assert response.status_code == 201, response.content
    assert response.data["status"] == TransactionStatus.COMPLETED
    assert balances(src, dst) == [Decimal("9749.50"), Decimal("350.50")]
    tx = Transaction.objects.get(pk=response.data["id"])
    entries = list(LedgerEntry.objects.filter(transaction=tx).values_list("direction", "amount"))
    assert sorted(entries) == [("CREDIT", Decimal("250.50")), ("DEBIT", Decimal("250.50"))]
    assert AIAnalysis.objects.filter(transaction=tx, succeeded=True).count() == 1


def test_amount_precision_and_float_safety(alice, bob, alice_client):
    _, src = alice
    _, dst = bob
    response = transfer(alice_client, src, dst, "10.555")
    assert response.status_code == 400
    assert response.data["error"]["code"] == "VALIDATION_ERROR"


def test_insufficient_funds_rejected_locally_without_ai(alice, bob, fake_ai):
    from .conftest import client_for

    _, src = bob  # 100.00
    _, dst = alice
    response = transfer(client_for("bob"), src, dst, "100.01")
    assert response.status_code == 422
    assert response.data["error"]["code"] == "INSUFFICIENT_FUNDS"
    assert fake_ai.fraud_payloads == []  # aucun appel IA, aucune transaction
    assert not Transaction.objects.exists()


def test_restricted_account_cannot_be_debited(alice, bob, alice_client, fake_ai):
    _, src = alice
    _, dst = bob
    Account.objects.filter(pk=src.pk).update(status=AccountStatus.RESTRICTED)
    response = transfer(alice_client, src, dst, "10.00")
    assert response.status_code == 422
    assert response.data["error"]["code"] == "ACCOUNT_NOT_OPERATIONAL"
    assert fake_ai.fraud_payloads == []


def test_missing_idempotency_key(alice, bob, alice_client):
    _, src = alice
    _, dst = bob
    response = alice_client.post(
        "/api/client/transfers",
        {"source_account_id": str(src.pk), "destination_account_number": dst.account_number, "amount": "1.00"},
        format="json",
    )
    assert response.status_code == 422
    assert response.data["error"]["code"] == "IDEMPOTENCY_KEY_REQUIRED"


def test_idempotent_replay_and_conflict(alice, bob, alice_client, fake_ai):
    _, src = alice
    _, dst = bob
    first = transfer(alice_client, src, dst, "100.00", key="same-key-123")
    replay = transfer(alice_client, src, dst, "100.00", key="same-key-123")
    assert first.status_code == 201
    assert replay.status_code == 200
    assert replay["Idempotent-Replayed"] == "true"
    assert replay.data["id"] == first.data["id"]
    assert balances(src)[0] == Decimal("9900.00")  # débité une seule fois
    assert len(fake_ai.fraud_payloads) == 1

    conflict = transfer(alice_client, src, dst, "999.00", key="same-key-123")
    assert conflict.status_code == 409
    assert conflict.data["error"]["code"] == "IDEMPOTENCY_CONFLICT"


def test_ai_unavailable_fallback_then_retry(alice, bob, alice_client, fake_ai):
    from apps.transactions.services import transaction_service

    _, src = alice
    _, dst = bob
    fake_ai.available = False
    response = transfer(alice_client, src, dst, "300.00")

    assert response.status_code == 202
    assert response.data["status"] == TransactionStatus.PENDING_ANALYSIS
    assert balances(src, dst) == [Decimal("10000.00"), Decimal("100.00")]  # aucun débit
    assert Notification.objects.filter(recipient_type="ADMIN", title__startswith="IA indisponible").exists()
    assert AIAnalysis.objects.filter(succeeded=False).count() == 1

    fake_ai.available = True
    result = transaction_service.retry_pending_analyses()
    assert result == {"processed": 1, "resolved": 1}
    assert Transaction.objects.get(pk=response.data["id"]).status == TransactionStatus.COMPLETED
    assert balances(src, dst) == [Decimal("9700.00"), Decimal("400.00")]


def test_ai_allow_never_bypasses_local_controls(alice, bob, alice_client, fake_ai):
    """L'IA dit ALLOW, mais le compte est restreint entre-temps : aucun débit."""
    _, src = alice
    _, dst = bob
    fake_ai.on_analyze = lambda payload: Account.objects.filter(pk=src.pk).update(status=AccountStatus.RESTRICTED)

    response = transfer(alice_client, src, dst, "50.00")
    assert response.data["status"] == TransactionStatus.FAILED
    assert "ACCOUNT_NOT_OPERATIONAL" in response.data["failure_reason"]
    assert balances(src, dst) == [Decimal("10000.00"), Decimal("100.00")]
    assert not LedgerEntry.objects.exists()


def test_ai_allow_never_bypasses_balance(alice, bob, alice_client, fake_ai):
    _, src = alice
    _, dst = bob
    fake_ai.on_analyze = lambda payload: Account.objects.filter(pk=src.pk).update(balance=Decimal("10.00"))
    response = transfer(alice_client, src, dst, "50.00")
    assert response.data["status"] == TransactionStatus.FAILED
    assert "INSUFFICIENT_FUNDS" in response.data["failure_reason"]
    assert balances(src)[0] == Decimal("10.00")


@pytest.mark.parametrize(
    "decision,level,expected",
    [("SUSPEND", "HIGH", TransactionStatus.SUSPENDED), ("REJECT", "CRITICAL", TransactionStatus.REJECTED)],
)
def test_suspend_and_reject_never_debit(alice, bob, alice_client, fake_ai, decision, level, expected):
    from apps.security.models import Incident

    _, src = alice
    _, dst = bob
    fake_ai.decision, fake_ai.risk_level, fake_ai.risk_score = decision, level, Decimal("90")
    response = transfer(alice_client, src, dst, "500.00")
    assert response.data["status"] == expected
    assert balances(src, dst) == [Decimal("10000.00"), Decimal("100.00")]
    assert Incident.objects.filter(transaction_id=response.data["id"], incident_type="FRAUD").exists()


def test_daily_limit_counts_pending_transfers(bob, fake_ai):
    from .conftest import client_for, make_customer

    _, src = make_customer("carol", "CUS-C", "ACC-CAROL-0001", balance="5000.00", limit="1000.00")
    _, dst = bob
    client = client_for("carol")
    fake_ai.available = False
    assert transfer(client, src, dst, "800.00").status_code == 202  # PENDING_ANALYSIS, compte dans le plafond
    response = transfer(client, src, dst, "300.00")
    assert response.status_code == 422
    assert response.data["error"]["code"] == "DAILY_LIMIT_EXCEEDED"


def test_client_cannot_use_foreign_account(alice, bob, fake_ai):
    from .conftest import client_for

    _, alice_acc = alice
    _, bob_acc = bob
    response = transfer(client_for("bob"), alice_acc, bob_acc, "1.00")
    assert response.status_code == 404
