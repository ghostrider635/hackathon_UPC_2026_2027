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
import time
import uuid

import requests
from django.conf import settings
from django.core.serializers.json import DjangoJSONEncoder

from apps.core import signing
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


class CircuitBreaker:
    """
    OWASP API10/API4 — après N échecs consécutifs, les appels à l'IA sont court-circuités
    pendant `open_seconds` (échec immédiat => repli sûr sans attendre un timeout à chaque virement).
    """

    def __init__(self, threshold: int, open_seconds: int) -> None:
        self.threshold = threshold
        self.open_seconds = open_seconds
        self.failures = 0
        self.opened_until = 0.0
        self._lock = threading.Lock()

    def before_call(self) -> None:
        if self.threshold <= 0:
            return
        with self._lock:
            if self.opened_until and time.monotonic() < self.opened_until:
                raise AIUnavailableError("disjoncteur IA ouvert (échecs répétés)")

    def record(self, success: bool) -> None:
        if self.threshold <= 0:
            return
        with self._lock:
            if success:
                self.failures, self.opened_until = 0, 0.0
                return
            self.failures += 1
            if self.failures >= self.threshold:
                self.opened_until = time.monotonic() + self.open_seconds
                logger.error("Disjoncteur IA ouvert pour %ss après %s échecs", self.open_seconds, self.failures)


class HttpAIClient(BaseAIClient):
    PATH_HEALTH = "/health"
    PATH_FRAUD = "/api/analyze/fraud"
    PATH_CYBER = "/api/analyze/cyber"
    PATH_ACTION_RESULT = "/api/events/action-result"
    PATH_CLIENT_RESPONSE = "/api/events/client-response"

    def __init__(self, base_url: str, api_key: str, timeout: float, event_timeout: float,
                 *, sign: bool = False, ca_bundle: str | None = None) -> None:
        self.base_url = base_url.rstrip("/")
        self.timeout = timeout
        self.event_timeout = event_timeout
        self.api_key = api_key
        self.sign = sign
        self.session = requests.Session()
        self.session.verify = ca_bundle or True  # OWASP A04 : TLS toujours vérifié
        self.session.trust_env = False  # pas de proxy implicite pour un flux inter-services
        self.session.max_redirects = 0  # OWASP A01/SSRF : aucune redirection suivie
        self.breaker = CircuitBreaker(settings.AI_CIRCUIT_FAILURE_THRESHOLD, settings.AI_CIRCUIT_OPEN_SECONDS)
        self.session.headers.update(
            {
                "Authorization": f"Bearer {api_key}",
                "Content-Type": "application/json",
                "Accept": "application/json",
                "User-Agent": "syanbank-backend/1.0",
            }
        )

    def _request(self, method: str, path: str, payload: dict | None = None, timeout: float | None = None) -> dict:
        self.breaker.before_call()
        try:
            result = self._do_request(method, path, payload, timeout)
        except AIUnavailableError:
            self.breaker.record(success=False)
            raise
        self.breaker.record(success=True)
        return result

    def _do_request(self, method: str, path: str, payload: dict | None, timeout: float | None) -> dict:
        url = f"{self.base_url}{path}"
        headers = {"X-Request-ID": current_request_id() or uuid.uuid4().hex}
        body = json.dumps(payload, cls=DjangoJSONEncoder) if payload is not None else None
        if self.sign:
            headers.update(signing.sign_headers(self.api_key, method, path, (body or "").encode()))
        try:
            response = self.session.request(
                method, url, data=body, headers=headers, timeout=timeout or self.timeout, allow_redirects=False
            )
        except requests.Timeout as exc:
            raise AIUnavailableError(f"timeout ({timeout or self.timeout}s) sur {path}") from exc
        except requests.RequestException as exc:
            raise AIUnavailableError(f"connexion impossible à {path} : {exc.__class__.__name__}") from exc

        if 300 <= response.status_code < 400:
            raise AIContractError(f"redirection refusée ({response.status_code}) sur {path}")
        if response.status_code >= 500:
            raise AIUnavailableError(f"HTTP {response.status_code} sur {path}")
        if response.status_code >= 400:
            raise AIContractError(f"HTTP {response.status_code} sur {path}")
        if len(response.content) > 256 * 1024:  # OWASP A10 : réponse anormalement volumineuse
            raise AIContractError(f"réponse trop volumineuse sur {path}")
        content_type = response.headers.get("Content-Type", "")
        if response.content and not content_type.split(";")[0].strip().lower() == "application/json":
            raise AIContractError(f"Content-Type inattendu ({content_type[:40]}) sur {path}")  # OWASP API10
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


#: Démonstration uniquement (DEMO_MODE) : simule une panne du moteur IA sans toucher à l'Ordinateur 2
DEMO_AI_DOWN_CACHE_KEY = "demo:ai-forced-down"


class _ForcedDownAIClient(BaseAIClient):
    def _down(self, *args, **kwargs):
        raise AIUnavailableError("moteur IA rendu indisponible par le mode démonstration")

    health = analyze_fraud = analyze_cyber = send_action_result = send_client_response = _down


def get_ai_client() -> BaseAIClient:
    if settings.DEMO_MODE:
        from django.core.cache import cache

        if cache.get(DEMO_AI_DOWN_CACHE_KEY):
            return _ForcedDownAIClient()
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
                        sign=settings.AI_SIGN_REQUESTS, ca_bundle=settings.AI_TLS_CA_BUNDLE,
                    )
                logger.info("Client IA initialisé : %s", _client.__class__.__name__)
    return _client


def set_ai_client(client: BaseAIClient | None) -> None:
    """Injection (tests) ou réinitialisation après changement de configuration."""
    global _client
    with _lock:
        _client = client
