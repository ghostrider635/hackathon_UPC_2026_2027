"""
Client du SyAnBank AI Engine (Ordinateur 2).

* HttpAIClient : REST JSON, `Authorization: Bearer AI_SERVICE_API_KEY`, timeouts configurables.
* MockAIClient : simulateur in-process (AI_MODE=mock), panne simulable (AI_MOCK_FAIL=true).

Toute erreur (réseau, timeout, HTTP, contrat) lève AIUnavailableError : l'appelant
applique alors le fallback sûr (aucun débit, PENDING_ANALYSIS, retry, admin).
"""
from __future__ import annotations

import json
import logging
import threading
import uuid

import requests
from django.conf import settings
from django.core.serializers.json import DjangoJSONEncoder

from apps.core.context import current_request_id

from . import mock_rules
from .contracts import (
    AIContractError,
    AIUnavailableError,
    CyberAnalysisResult,
    FraudAnalysisResult,
    parse_cyber_response,
    parse_fraud_response,
)

logger = logging.getLogger(__name__)

__all__ = ["AIUnavailableError", "AIContractError", "BaseAIClient", "HttpAIClient", "MockAIClient", "get_ai_client"]


class BaseAIClient:
    def health(self) -> dict:
        raise NotImplementedError

    def analyze_fraud(self, payload: dict) -> FraudAnalysisResult:
        raise NotImplementedError

    def analyze_cyber(self, payload: dict) -> CyberAnalysisResult:
        raise NotImplementedError

    def send_action_result(self, payload: dict) -> dict:
        raise NotImplementedError

    def send_client_response(self, payload: dict) -> dict:
        raise NotImplementedError


class HttpAIClient(BaseAIClient):
    PATH_HEALTH = "/health"
    PATH_FRAUD = "/api/analyze/fraud"
    PATH_CYBER = "/api/analyze/cyber"
    PATH_ACTION_RESULT = "/api/events/action-result"
    PATH_CLIENT_RESPONSE = "/api/events/client-response"

    def __init__(self, base_url: str, api_key: str, timeout: float, event_timeout: float) -> None:
        self.base_url = base_url.rstrip("/")
        self.timeout = timeout
        self.event_timeout = event_timeout
        self.session = requests.Session()
        self.session.headers.update(
            {
                "Authorization": f"Bearer {api_key}",
                "Content-Type": "application/json",
                "Accept": "application/json",
                "User-Agent": "syanbank-backend/1.0",
            }
        )

    def _request(self, method: str, path: str, payload: dict | None = None, timeout: float | None = None) -> dict:
        url = f"{self.base_url}{path}"
        headers = {"X-Request-ID": current_request_id() or uuid.uuid4().hex}
        body = json.dumps(payload, cls=DjangoJSONEncoder) if payload is not None else None
        try:
            response = self.session.request(method, url, data=body, headers=headers, timeout=timeout or self.timeout)
        except requests.Timeout as exc:
            raise AIUnavailableError(f"timeout ({timeout or self.timeout}s) sur {path}") from exc
        except requests.RequestException as exc:
            raise AIUnavailableError(f"connexion impossible à {path} : {exc.__class__.__name__}") from exc

        if response.status_code >= 500:
            raise AIUnavailableError(f"HTTP {response.status_code} sur {path}")
        if response.status_code >= 400:
            raise AIContractError(f"HTTP {response.status_code} sur {path}")
        try:
            return response.json() if response.content else {}
        except ValueError as exc:
            raise AIContractError(f"réponse non JSON sur {path}") from exc

    def health(self) -> dict:
        return self._request("GET", self.PATH_HEALTH, timeout=min(self.timeout, 2.0))

    def analyze_fraud(self, payload: dict) -> FraudAnalysisResult:
        return parse_fraud_response(self._request("POST", self.PATH_FRAUD, payload))

    def analyze_cyber(self, payload: dict) -> CyberAnalysisResult:
        return parse_cyber_response(self._request("POST", self.PATH_CYBER, payload, timeout=self.event_timeout))

    def send_action_result(self, payload: dict) -> dict:
        return self._request("POST", self.PATH_ACTION_RESULT, payload, timeout=self.event_timeout)

    def send_client_response(self, payload: dict) -> dict:
        return self._request("POST", self.PATH_CLIENT_RESPONSE, payload, timeout=self.event_timeout)


class MockAIClient(BaseAIClient):
    """Simulateur in-process — mêmes règles que tools/mock_ai_server.py."""

    def _check(self) -> None:
        if settings.AI_MOCK_FAIL:
            raise AIUnavailableError("mock : IA indisponible (AI_MOCK_FAIL=true)")

    def health(self) -> dict:
        self._check()
        return {"status": "ok", "engine": "mock"}

    def analyze_fraud(self, payload: dict) -> FraudAnalysisResult:
        self._check()
        return parse_fraud_response(mock_rules.analyze_fraud(payload))

    def analyze_cyber(self, payload: dict) -> CyberAnalysisResult:
        self._check()
        return parse_cyber_response(mock_rules.analyze_cyber(payload))

    def send_action_result(self, payload: dict) -> dict:
        self._check()
        return {"received": True}

    def send_client_response(self, payload: dict) -> dict:
        self._check()
        return {"received": True}


_client: BaseAIClient | None = None
_lock = threading.Lock()


def get_ai_client() -> BaseAIClient:
    global _client
    if _client is None:
        with _lock:
            if _client is None:
                if settings.AI_MODE == "mock":
                    _client = MockAIClient()
                else:
                    _client = HttpAIClient(
                        settings.AI_BASE_URL, settings.AI_SERVICE_API_KEY,
                        settings.AI_TIMEOUT_SECONDS, settings.AI_EVENT_TIMEOUT_SECONDS,
                    )
                logger.info("Client IA initialisé : %s", _client.__class__.__name__)
    return _client


def set_ai_client(client: BaseAIClient | None) -> None:
    """Injection (tests) ou réinitialisation après changement de configuration."""
    global _client
    with _lock:
        _client = client
