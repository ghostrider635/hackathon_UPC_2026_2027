"""
Scénarios de démonstration (/api/demo/*) — actifs seulement si DEMO_MODE=true (interdit hors DEBUG).

Chaque scénario exécute le VRAI circuit (services métier, middleware de sécurité, moteur IA réel ou
simulé) sur les comptes de démonstration créés par `seed_demo`, puis rapporte ce qui s'est réellement
passé. Aucun résultat n'est inventé : si le comportement attendu ne se produit pas, l'étape le dit.
"""
from __future__ import annotations

import json
import secrets
from decimal import Decimal

from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.http import Http404
from django.test import RequestFactory
from django.utils import timezone
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.models import Account, Beneficiary, Customer
from apps.accounts.services import auth_service
from apps.audit.services import audit_service
from apps.core.actors import Actor
from apps.core.authentication import BankSessionAuthentication
from apps.core.enums import AccountStatus, RiskLevel, SecurityEventType
from apps.core.exceptions import DomainError
from rest_framework.permissions import IsAuthenticated
from apps.security.models import RateLimitRule, SecurityEvent, Verification
from apps.security.services import security_service, verification_service
from apps.transactions.services import transaction_service

from . import presenters as p
from . import serializers as s
from . import services

from apps.ai_integration.services.ai_client import DEMO_AI_DOWN_CACHE_KEY as AI_DOWN_KEY  # noqa: E402
DEMO_CLIENT = "gmbuyi"
DEMO_USERS = ("gmbuyi", "pkabongo", "jmukendi", "ekasongo", "nmbala", "dngalula")


def _step(label: str, status: str = "done") -> dict:
    return {"label": label, "status": status}


def _customer(username: str) -> Customer:
    customer = Customer.objects.select_related("user").filter(user__username=username).first()
    if customer is None:
        raise DomainError(f"Compte de démonstration « {username} » absent : lancer `manage.py seed_demo`",
                          code="DEMO_DATA_MISSING", status_code=409)
    return customer


def _usd_account(customer: Customer) -> Account:
    return customer.accounts.filter(currency="USD").order_by("created_at").first()


def _beneficiary(customer: Customer, target_username: str, alias: str, *, fresh: bool = False) -> Beneficiary:
    target = _usd_account(_customer(target_username))
    if fresh:
        Beneficiary.objects.filter(customer=customer, account=target).delete()
    beneficiary, _ = Beneficiary.objects.get_or_create(customer=customer, account=target, defaults={"alias": alias})
    return beneficiary


class _Refused(Exception):
    """Refus par un contrôle bancaire local AVANT toute analyse IA (plafond, solde, statut…)."""

    def __init__(self, error: DomainError):
        super().__init__(error.message)
        self.error = error


def _transfer(customer: Customer, beneficiary: Beneficiary, amount: str, description: str, *,
              ip: str = "10.20.0.15", device: str = "DEV-DEMO-WEB"):
    try:
        tx, _ = transaction_service.initiate_transfer(transaction_service.TransferRequest(
            user=customer.user, source_account_id=_usd_account(customer).pk,
            destination_account_number=beneficiary.account.account_number, amount=Decimal(amount), currency="USD",
            description=description, idempotency_key=f"DEMO-{secrets.token_hex(12)}", client_ip=ip, device_id=device,
        ))
    except DomainError as exc:
        raise _Refused(exc) from exc
    tx.refresh_from_db()
    return tx


def _decision_steps(tx) -> list[dict]:
    status = p.web_tx_status(tx.status)
    steps = [_step(f"fraud_agent : {tx.ai_decision or 'aucune décision (IA indisponible)'} · risque "
                   f"{tx.risk_level or '—'} · {'; '.join(tx.decision_reasons or []) or tx.last_analysis_error or '—'}",
                   "done" if tx.ai_decision else "warning")]
    messages = {
        "EXECUTED": ("Contrôles bancaires OK sous verrou → EXECUTED, compte débité", "done"),
        "PENDING_VERIFICATION": ("Aucun débit : vérification demandée au client (Centre de sécurité)", "done"),
        "SUSPENDED": ("Transaction suspendue, aucun débit", "done"),
        "REJECTED": (f"Transaction rejetée, aucun débit ({tx.failure_reason or 'décision de sécurité'})", "done"),
        "PENDING_ANALYSIS": ("IA indisponible : PENDING_ANALYSIS, aucun débit, nouvelle analyse planifiée", "warning"),
    }
    label, level = messages.get(status, (status, "info"))
    steps.append(_step(f"{status} — {label}", level))
    return steps


def _incident_for(tx) -> str | None:
    incident = tx.incidents.order_by("created_at").first() if tx else None
    return incident.reference if incident else None


# --------------------------------------------------------------------------- #
# Scénarios
# --------------------------------------------------------------------------- #
def run_normal():
    client = _customer(DEMO_CLIENT)
    beneficiary = _beneficiary(client, "jmukendi", "Jonathan")
    steps = [_step(f"{client.full_name} vire 150 USD à {beneficiary.alias} (bénéficiaire connu)", "info")]
    tx = _transfer(client, beneficiary, "150.00", "Frais scolaires")
    return steps + _decision_steps(tx), tx


def run_suspicious():
    client = _customer(DEMO_CLIENT)
    beneficiary = _beneficiary(client, "dngalula", "Concessionnaire", fresh=True)
    steps = [_step("Nouveau bénéficiaire ajouté à l'instant puis virement de 8 500 USD", "info")]
    tx = _transfer(client, beneficiary, "8500.00", "Achat véhicule")
    return steps + _decision_steps(tx), tx


def run_brute_force():
    ip, target = "185.220.101.45", "pkabongo"
    outcomes = {"refusées": 0, "verrouillées": 0, "limitées (429)": 0}
    for _ in range(15):
        try:
            auth_service.login(username=target, password=f"wrong-{secrets.token_hex(4)}", ip=ip,
                               user_agent="python-requests/2.31")
        except DomainError as exc:
            key = {"RATE_LIMITED": "limitées (429)", "ACCOUNT_LOCKED": "verrouillées"}.get(exc.code, "refusées")
            outcomes[key] += 1
    events = SecurityEvent.objects.filter(source_ip=ip).count()
    return [
        _step(f"15 tentatives de connexion sur « {target} » depuis {ip}", "info"),
        _step("Résultat : " + ", ".join(f"{n} {k}" for k, n in outcomes.items()), "done"),
        _step(f"{events} événements de sécurité enregistrés et transmis au cyber_agent (sans mot de passe)", "done"),
    ], None


def run_sql_injection():
    from apps.core.middleware.security import SuspiciousInputMiddleware

    ip = "171.25.193.77"
    request = RequestFactory(REMOTE_ADDR=ip).post(
        "/api/auth/login", data=json.dumps({"username": "admin' OR '1'='1' --", "password": "x"}),
        content_type="application/json",
    )
    reached_view = []
    response = SuspiciousInputMiddleware(lambda r: reached_view.append(True) or Response(status=200))(request)
    blocked = response.status_code == 400 and not reached_view
    event = SecurityEvent.objects.filter(source_ip=ip, event_type=SecurityEventType.SUSPICIOUS_INPUT).first()
    return [
        _step(f"Charge « admin' OR '1'='1' -- » soumise sur /api/auth/login depuis {ip}", "info"),
        _step("Validation des entrées : requête rejetée (HTTP 400), aucune requête SQL exécutée" if blocked
              else f"Requête NON bloquée (HTTP {response.status_code}) : vérifier SECURITY_BLOCK_SUSPICIOUS_INPUT",
              "done" if blocked else "warning"),
        _step(f"Événement {event.event_type} transmis au cyber_agent (indicateurs seuls, sans la charge)" if event
              else "Aucun événement enregistré", "done" if event else "warning"),
    ], None


def run_adaptive():
    return [
        _step("Ce scénario suppose un échec simulé d'action de défense.", "info"),
        _step("Non rejoué sur le backend réel : les actions des agents sont exécutées pour de vrai et leur résultat "
              "est vérifié ; aucun échec n'est fabriqué. La boucle FAILED → stratégie alternative reste visible "
              "dans « Actions des agents » lorsqu'une action échoue réellement.", "warning"),
    ], None


def run_combined():
    client = _customer(DEMO_CLIENT)
    ip, device = "103.21.244.9", "DEV-SG-LINUX"
    security_service.record_event(
        SecurityEventType.SESSION_ANOMALY, RiskLevel.HIGH, ip=ip, user=client.user,
        details={"reason": "NEW_DEVICE_FOREIGN_IP", "device_id": device},
    )
    beneficiary = _beneficiary(client, "nmbala", "Urgent", fresh=True)
    steps = [_step(f"Connexion au compte de {client.full_name} depuis un nouvel appareil ({ip})", "info"),
             _step("Événement SESSION_ANOMALY transmis au cyber_agent", "done"),
             _step("Virement de 4 800 USD vers un bénéficiaire ajouté à l'instant, depuis cet appareil", "info")]
    tx = _transfer(client, beneficiary, "4800.00", "Urgent", ip=ip, device=device)
    return steps + _decision_steps(tx), tx


def run_contest():
    client = _customer(DEMO_CLIENT)
    beneficiary = _beneficiary(client, "ekasongo", "Inconnu", fresh=True)
    tx = _transfer(client, beneficiary, "950.00", "", ip="41.243.12.7", device="DEV-UNKNOWN")
    steps = [_step(f"Virement de 950 USD vers un nouveau bénéficiaire depuis un appareil inconnu → "
                   f"{p.web_tx_status(tx.status)}", "info")]
    verification = Verification.objects.filter(transaction=tx, status="PENDING").first()
    if verification is None:
        steps.append(_step(f"Aucune vérification créée (décision directe {p.web_tx_status(tx.status)}) : "
                           "la contestation ne s'applique pas.", "warning"))
        return steps, tx
    verification_service.respond(verification.pk, user=client.user, decision=verification_service.DENY,
                                 ip="41.243.12.7")
    tx.refresh_from_db()
    steps += [_step("Le client conteste l'opération via son application", "done"),
              _step(f"Vérification DENIED → transaction {p.web_tx_status(tx.status)}, incident de fraude ouvert", "done")]
    return steps, tx


SCENARIOS = {
    "normal": run_normal, "suspicious": run_suspicious, "brute-force": run_brute_force,
    "sql-injection": run_sql_injection, "adaptive": run_adaptive, "combined": run_combined, "contest": run_contest,
}


# --------------------------------------------------------------------------- #
# Vues
# --------------------------------------------------------------------------- #
class DemoView(APIView):
    authentication_classes = [BankSessionAuthentication]
    permission_classes = [IsAuthenticated]

    def initial(self, request, *args, **kwargs):
        if not settings.DEMO_MODE:  # surface inexistante hors démonstration
            raise Http404
        super().initial(request, *args, **kwargs)


class ScenarioRunView(DemoView):
    def post(self, request, scenario_id):
        runner = SCENARIOS.get(scenario_id)
        if runner is None:
            raise Http404
        try:
            steps, tx = runner()
        except _Refused as refused:  # le récit montre le refus réel, sans erreur HTTP
            steps, tx = [_step(f"Contrôle bancaire local : opération refusée avant analyse IA — "
                               f"{refused.error.message} ({refused.error.code}), aucun débit", "done"),
                         _step("Réinitialisez la démonstration ou attendez la fin de la fenêtre de plafond "
                               "pour rejouer ce scénario.", "info")], None
        audit_service.record("DEMO_SCENARIO_RUN", actor=Actor.from_user(request.user), target_type="DEMO",
                             target_id=scenario_id, details={"transaction": tx.reference if tx else None})
        return Response({"scenario_id": scenario_id, "steps": steps,
                         "transaction_id": tx.reference if tx else None, "incident_id": _incident_for(tx)})


class AIAvailabilityView(DemoView):
    def post(self, request):
        serializer = s.DemoAvailabilitySerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        available = serializer.validated_data["available"]
        if available:
            cache.delete(AI_DOWN_KEY)
        else:
            cache.set(AI_DOWN_KEY, True, None)
        services.reset_ai_health_cache()
        audit_service.record("DEMO_AI_AVAILABILITY", actor=Actor.from_user(request.user), target_type="DEMO",
                             target_id="ai", details={"available": available})
        return Response({"ai_available": available})


class ResetView(DemoView):
    """Remet la démonstration en état de marche (l'historique et l'audit sont conservés)."""

    def post(self, request):
        cache.delete(AI_DOWN_KEY)
        services.reset_ai_health_cache()
        now = timezone.now()
        RateLimitRule.objects.filter(revoked_at__isnull=True, expires_at__gt=now).update(revoked_at=now)
        User = get_user_model()
        for username in DEMO_USERS:
            security_service.clear_login_failures(username)
        Customer.objects.filter(user__username__in=DEMO_USERS).update(failed_login_count=0, locked_until=None)
        User.objects.filter(username__in=DEMO_USERS).update(is_active=True)
        Account.objects.filter(customer__user__username__in=DEMO_USERS).exclude(status=AccountStatus.ACTIVE).update(
            status=AccountStatus.ACTIVE, status_reason="Réinitialisation de la démonstration", is_monitored=False)
        cache.delete_many([f"benef-miss:{c}" for c in Customer.objects.filter(
            user__username__in=DEMO_USERS).values_list("pk", flat=True)])
        audit_service.record("DEMO_RESET", actor=Actor.from_user(request.user), target_type="DEMO", target_id="reset")
        return Response({"status": "ok"})
