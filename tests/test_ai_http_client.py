"""Client HTTP réel contre le simulateur tools/mock_ai_server.py (sans réseau externe)."""
import socket
import sys
import threading
from pathlib import Path

import pytest

from apps.ai_integration.services.ai_client import AIContractError, AIUnavailableError, HttpAIClient

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "tools"))
import mock_ai_server  # noqa: E402

KEY = "http-test-key"


@pytest.fixture
def mock_server():
    server = mock_ai_server.make_server("127.0.0.1", 0, KEY, log=False)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    yield f"http://127.0.0.1:{server.server_address[1]}", server
    server.shutdown()


def _client(url, key=KEY, timeout=2.0):
    return HttpAIClient(url, key, timeout, timeout)


def test_fraud_analysis_round_trip(mock_server):
    url, _ = mock_server
    result = _client(url).analyze_fraud({"transaction_id": "t1", "amount": "15000.00", "context": {"new_beneficiary": True, "balance_ratio": "0.95"}})
    assert result.decision == "REJECT"
    assert result.risk_level == "CRITICAL"


def test_small_amount_allowed(mock_server):
    url, _ = mock_server
    assert _client(url).analyze_fraud({"amount": "20.00", "context": {}}).decision == "ALLOW"


def test_cyber_and_events(mock_server):
    url, server = mock_server
    client = _client(url)
    result = client.analyze_cyber({"event_type": "SUSPICIOUS_INPUT", "source_ip": "10.0.0.7", "details": {}})
    assert result.risk_level == "HIGH"
    assert result.recommended_actions[0]["action_type"] == "RATE_LIMIT_SOURCE"
    assert client.send_action_result({"action_id": "a"}) == {"received": True}
    assert server.RequestHandlerClass.events[0]["path"] == "/api/events/action-result"


def test_wrong_key_is_contract_error(mock_server):
    url, _ = mock_server
    with pytest.raises(AIContractError):
        _client(url, key="bad").analyze_fraud({"amount": "1"})


def test_unreachable_engine_is_unavailable():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        port = s.getsockname()[1]  # port libéré : connexion refusée
    with pytest.raises(AIUnavailableError):
        _client(f"http://127.0.0.1:{port}", timeout=0.5).analyze_fraud({"amount": "1"})


def test_engine_down_503():
    server = mock_ai_server.make_server("127.0.0.1", 0, KEY, fail=True, log=False)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    try:
        with pytest.raises(AIUnavailableError):
            _client(f"http://127.0.0.1:{server.server_address[1]}").health()
    finally:
        server.shutdown()
