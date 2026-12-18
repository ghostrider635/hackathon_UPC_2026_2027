import uuid
from datetime import timedelta
from decimal import Decimal

import pytest
from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.utils import timezone
from rest_framework.test import APIClient

from apps.accounts.models import Account, Beneficiary, Customer
from apps.ai_integration.services import ai_client as ai_module
from apps.ai_integration.services.contracts import AIUnavailableError, CyberAnalysisResult, FraudAnalysisResult
from apps.core.enums import AccountStatus

PASSWORD = "Test-Password-2026!"
SERVICE_KEY = "test-service-key-0123456789abcdef0123"


class FakeAIClient(ai_module.BaseAIClient):
    """IA pilotable par les tests ; enregistre tout ce qui lui est envoyé."""

    def __init__(self):
        self.available = True
        self.decision = "ALLOW"
        self.risk_level = "LOW"
        self.risk_score = Decimal("10")
        self.on_analyze = None
        self.fraud_payloads: list[dict] = []
        self.cyber_payloads: list[dict] = []
        self.events: list[tuple[str, dict]] = []

    def _check(self):
        if not self.available:
            raise AIUnavailableError("fake: IA indisponible")

    def health(self):
        self._check()
        return {"status": "ok"}

    def analyze_fraud(self, payload):
        self.fraud_payloads.append(payload)
        self._check()
        if self.on_analyze:
            self.on_analyze(payload)
        return FraudAnalysisResult(
            analysis_id=f"fake-{uuid.uuid4().hex[:8]}", decision=self.decision, risk_score=self.risk_score,
            risk_level=self.risk_level, reasons=["TEST"], raw={"decision": self.decision},
        )

    def analyze_cyber(self, payload):
        self.cyber_payloads.append(payload)
        self._check()
        return CyberAnalysisResult(analysis_id="fake-cyber", risk_score=Decimal("10"), risk_level="LOW", raw={})

    def send_action_result(self, payload):
        self._check()
        self.events.append(("action-result", payload))
        return {}

    def send_client_response(self, payload):
        self._check()
        self.events.append(("client-response", payload))
        return {}


@pytest.fixture(autouse=True)
def fake_ai(db):
    cache.clear()
    fake = FakeAIClient()
    ai_module.set_ai_client(fake)
    yield fake
    ai_module.set_ai_client(None)


def make_customer(username, ref, number, balance="1000.00", status=AccountStatus.ACTIVE, limit="10000.00"):
    user = get_user_model().objects.create_user(username=username, password=PASSWORD)
    customer = Customer.objects.create(user=user, customer_ref=ref, full_name=username.title())
    account = Account.objects.create(
        customer=customer, account_number=number, currency="USD", balance=Decimal(balance), status=status,
        daily_transfer_limit=Decimal(limit),
    )
    return customer, account


def login(client: APIClient, username: str, password: str = PASSWORD):
    return client.post("/api/auth/login", {"username": username, "password": password}, format="json")


def client_for(username: str, ip: str = "10.0.0.10") -> APIClient:
    client = APIClient(REMOTE_ADDR=ip)
    response = login(client, username)
    assert response.status_code == 200, response.content
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {response.data['token']}")
    client.session_id = str(response.data["session_id"])
    client.customer = Customer.objects.filter(user__username=username).first()
    return client


@pytest.fixture
def alice():
    return make_customer("alice", "CUS-A", "ACC-ALICE-0001", balance="10000.00")


@pytest.fixture
def bob():
    return make_customer("bob", "CUS-B", "ACC-BOB-0001", balance="100.00")


@pytest.fixture
def alice_client(alice):
    return client_for("alice")


@pytest.fixture
def admin_client():
    # Super-administrateur : toutes les permissions fonctionnelles (OWASP API5)
    get_user_model().objects.create_user(username="admin", password=PASSWORD, is_staff=True, is_superuser=True)
    return client_for("admin", ip="10.0.0.99")


@pytest.fixture
def analyst_client():
    """Staff en lecture seule : aucune permission d'écriture back-office."""
    get_user_model().objects.create_user(username="analyste", password=PASSWORD, is_staff=True)
    return client_for("analyste", ip="10.0.0.98")


@pytest.fixture
def service_client():
    client = APIClient(REMOTE_ADDR="192.168.10.2")
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {SERVICE_KEY}")
    return client


def ensure_beneficiary(owner: Customer, destination: Account, alias: str = "Bénéficiaire test", age_days: int = 30):
    """Bénéficiaire enregistré (ancien par défaut : « connu »), seule destination possible d'un virement."""
    beneficiary, created = Beneficiary.objects.get_or_create(customer=owner, account=destination,
                                                             defaults={"alias": alias})
    if created and age_days:
        Beneficiary.objects.filter(pk=beneficiary.pk).update(created_at=timezone.now() - timedelta(days=age_days))
    return beneficiary


def transfer(client, source: Account, destination: Account, amount: str, key: str | None = None, **extra):
    """POST /api/client/transfers au format du frontend ({account_id, beneficiary_id, amount, currency})."""
    owner = getattr(client, "customer", None) or source.customer
    beneficiary = ensure_beneficiary(owner, destination)
    body = {"account_id": str(source.pk), "beneficiary_id": str(beneficiary.pk), "amount": amount,
            "currency": source.currency, **extra}
    headers = {"HTTP_IDEMPOTENCY_KEY": key or f"key-{uuid.uuid4().hex}"}
    return client.post("/api/client/transfers", body, format="json", **headers)


def tx_of(response):
    """Transaction réelle derrière une réponse (l'identifiant exposé au frontend est la référence TX-…)."""
    from apps.transactions.models import Transaction

    return Transaction.objects.get(reference=response.data["id"])


def execute_action(client, action_type, target_type, target_id, action_id=None, **extra):
    body = {"action_id": action_id or f"act-{uuid.uuid4().hex[:16]}", "action_type": action_type,
            "target_type": target_type, "target_id": str(target_id), "reason": "Test agent", **extra}
    return client.post("/api/actions/execute", body, format="json")
