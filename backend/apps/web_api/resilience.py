"""
Exercice de cyber-résilience Red → Blue → Purple (/api/demo/exercises/*).

Un exercice enchaîne trois phases sur les comptes de démonstration, dans la sandbox,
et ne rapporte QUE ce qui s'est réellement produit :

- **red_teamer**  : rejoue une attaque contrôlée (réutilise les scénarios de `demo.py`,
  qui passent par les vrais services et le vrai middleware de sécurité).
- **blue_teamer** : OBSERVE la réponse défensive réelle de la banque sur la fenêtre de
  l'attaque — événements de sécurité, décisions des agents IA, actions de confinement
  exécutées, incidents ouverts — et produit des RECOMMANDATIONS (texte, soumises à revue
  humaine). Il n'applique aucun correctif et ne modifie aucun fichier.
- **purple_teamer** : rejoue un parcours bancaire légitime pour prouver la non-régression,
  puis calcule MTTD, MTTR et un score de résilience transparent.

Aucun outil offensif n'est piloté ici, aucune cible hors sandbox, aucun patch automatique.
Surface inexistante hors DEMO_MODE (donc interdite en production, cf. check E010).
"""
from __future__ import annotations

from datetime import timedelta

from django.http import Http404
from django.utils import timezone
from rest_framework.response import Response

from apps.accounts.models import Beneficiary
from apps.actions.models import AgentAction
from apps.ai_integration.models import AIAnalysis
from apps.audit.services import audit_service
from apps.core.actors import Actor
from apps.core.enums import RiskLevel, SecurityEventType
from apps.security.models import Incident, SecurityEvent

from . import demo
from . import presenters as p

CRITICAL_LEVELS = {RiskLevel.HIGH, RiskLevel.CRITICAL}

# Parcours légitime de contrôle : persona sain (jamais cible d'un scénario), bénéficiaire
# ancien et montant modeste → doit rester EXECUTED même pendant l'attaque.
LEGIT_SOURCE = "jmukendi"
LEGIT_TARGET = "ekasongo"
LEGIT_AMOUNT = "25.00"

# Recommandations factuelles, dérivées des événements RÉELLEMENT observés. Chacune renvoie
# à un contrôle existant ; toutes sont consultatives et exigent une revue humaine.
_RECOMMENDATIONS = {
    SecurityEventType.LOGIN_FAILED:
        "Tentatives de connexion répétées : vérifier LOGIN_MAX_ATTEMPTS / LOGIN_LOCK_MINUTES ; "
        "envisager une règle de blocage IP temporaire (revue humaine requise avant application).",
    SecurityEventType.ACCOUNT_LOCKED:
        "Verrouillage de compte déclenché : contrôle nominal — confirmer la durée LOGIN_LOCK_MINUTES.",
    SecurityEventType.SUSPICIOUS_INPUT:
        "Entrée malveillante bloquée par la validation stricte : aucune action requise, "
        "conserver SECURITY_BLOCK_SUSPICIOUS_INPUT=true.",
    SecurityEventType.RATE_LIMITED:
        "Quota dépassé et appliqué : vérifier que les seuils THROTTLE_* restent adaptés au trafic légitime.",
    SecurityEventType.TRANSFER_VELOCITY:
        "Vélocité de virements anormale : le plafond horaire a joué — confirmer TRANSFER_MAX_PER_HOUR.",
    SecurityEventType.SESSION_ANOMALY:
        "Anomalie de session : la ré-authentification (step-up) est le contrôle adéquat, "
        "déjà déclenchée si l'IA a demandé VERIFY.",
    SecurityEventType.BENEFICIARY_ADDED:
        "Virement vers un bénéficiaire récent : la vérification step-up par mot de passe est le contrôle attendu.",
}


def _steps(items):
    return [demo._step(label, status) for label, status in items]


def _run_legitimate_path():
    """Virement légitime de contrôle (non-régression). Renvoie (transaction, statut_web) ou (None, refus)."""
    client = demo._customer(LEGIT_SOURCE)
    beneficiary = demo._beneficiary(client, LEGIT_TARGET, "Partenaire habituel")
    Beneficiary.objects.filter(pk=beneficiary.pk).update(created_at=timezone.now() - timedelta(days=90))
    try:
        tx = demo._transfer(client, beneficiary, LEGIT_AMOUNT, "Opération légitime de contrôle",
                            ip="10.20.0.30", device="DEV-DEMO-CTRL")
    except demo._Refused as refused:
        return None, f"REFUSED:{refused.error.code}"
    return tx, p.web_tx_status(tx.status)


def _highest_level(levels) -> str:
    order = [RiskLevel.LOW, RiskLevel.MEDIUM, RiskLevel.HIGH, RiskLevel.CRITICAL]
    present = [lv for lv in levels if lv in order]
    return max(present, key=order.index) if present else "—"


def run_exercise(scenario_id: str, *, user) -> dict:
    runner = demo.SCENARIOS.get(scenario_id)
    if runner is None:
        raise Http404
    is_attack = scenario_id != "normal"
    t0 = timezone.now()

    # --- RED : attaque contrôlée -------------------------------------------------------- #
    refused = None
    try:
        red_steps, attack_tx = runner()
    except demo._Refused as exc:
        refused, attack_tx = exc, None
        red_steps = _steps([
            (f"Contrôle bancaire local : attaque refusée avant analyse IA — {exc.error.message} "
             f"({exc.error.code}), aucun débit", "done"),
        ])
    t_detect = timezone.now()

    # --- BLUE : observation de la réponse défensive réelle sur [t0, t_detect) ----------- #
    window = {"created_at__gte": t0, "created_at__lt": t_detect}
    events = list(SecurityEvent.objects.filter(**window).order_by("created_at"))
    analyses = list(AIAnalysis.objects.filter(**window).order_by("created_at"))
    actions = list(AgentAction.objects.filter(**window).order_by("created_at"))
    incidents = list(Incident.objects.filter(**window).order_by("created_at"))

    decisions = [a.decision for a in analyses if a.decision]
    actions_verified = sum(1 for a in actions if a.verified)
    recommendations = []
    for event_type in dict.fromkeys(e.event_type for e in events):  # dédupliqué, ordre conservé
        if event_type in _RECOMMENDATIONS:
            recommendations.append(_RECOMMENDATIONS[event_type])

    blue_steps = _steps([
        (f"{len(events)} événement(s) de sécurité détecté(s) "
         f"(sévérité la plus élevée : {_highest_level(e.severity for e in events)})",
         "done" if (events or not is_attack) else "warning"),
        (f"{len(analyses)} analyse(s) des agents IA — décisions : {', '.join(decisions) or 'aucune'}",
         "done" if analyses else "info"),
        (f"{len(actions)} action(s) de confinement exécutée(s), dont {actions_verified} vérifiée(s)",
         "done" if actions else "info"),
        (f"{len(incidents)} incident(s) ouvert(s) : "
         f"{', '.join(i.reference for i in incidents) or 'aucun'}", "done" if incidents else "info"),
        ("Aucun correctif appliqué automatiquement : les recommandations ci-dessous sont soumises à revue humaine.",
         "info"),
    ])

    # --- PURPLE : non-régression + métriques -------------------------------------------- #
    legit_tx, legit_status = _run_legitimate_path()
    legit_ok = legit_status == "EXECUTED"
    attack_status = p.web_tx_status(attack_tx.status) if attack_tx else None
    unauthorized_debit = (attack_tx is not None and attack_status == "EXECUTED"
                          and attack_tx.risk_level in CRITICAL_LEVELS)

    detected = bool(events) or any(a.risk_level in CRITICAL_LEVELS for a in analyses) or bool(incidents) \
        or refused is not None

    components = {"flux_legitime_intact": legit_ok}
    if is_attack:
        components["attaque_detectee_ou_bloquee"] = detected
        components["aucun_debit_non_autorise"] = not unauthorized_debit
    else:
        components["aucune_fausse_alerte_critique"] = not any(i.risk_level in CRITICAL_LEVELS for i in incidents)
    resilience_score = round(100 * sum(1 for ok in components.values() if ok) / len(components))

    first_event = events[0].created_at if events else None
    mttd_seconds = round((first_event - t0).total_seconds(), 2) if first_event else None
    resolved = [i for i in incidents if i.resolved_at]
    mttr_seconds = round((resolved[0].resolved_at - resolved[0].created_at).total_seconds(), 2) if resolved else None

    purple_steps = _steps([
        (f"Rejeu d'un virement légitime ({LEGIT_SOURCE} → {LEGIT_TARGET}, {LEGIT_AMOUNT} USD) pendant l'exercice",
         "info"),
        ("Le parcours bancaire légitime reste disponible (EXECUTED) : aucune régression"
         if legit_ok else f"Parcours légitime dégradé : {legit_status} — à investiguer",
         "done" if legit_ok else "warning"),
        (f"Score de résilience : {resilience_score}/100 · MTTD : "
         f"{mttd_seconds if mttd_seconds is not None else '—'} s · "
         f"MTTR : {mttr_seconds if mttr_seconds is not None else '—'} s", "done"),
    ])

    return {
        "scenario_id": scenario_id,
        "started_at": p._iso(t0),
        "red_teamer": {
            "title": "Red — attaque contrôlée",
            "steps": red_steps,
            "transaction_id": attack_tx.reference if attack_tx else None,
            "refused_by_local_control": refused is not None,
        },
        "blue_teamer": {
            "title": "Blue — détection et réponse (observées)",
            "steps": blue_steps,
            "events": [p.event_dto(e) for e in events],
            "decisions": decisions,
            "actions_count": len(actions),
            "actions_verified": actions_verified,
            "incidents": [i.reference for i in incidents],
            "recommendations": recommendations,
        },
        "purple_teamer": {
            "title": "Purple — résilience et non-régression",
            "steps": purple_steps,
            "legitimate_transaction_id": legit_tx.reference if legit_tx else None,
            "legitimate_status": legit_status,
        },
        "metrics": {
            "resilience_score": resilience_score,
            "components": components,
            "mttd_seconds": mttd_seconds,
            "mttr_seconds": mttr_seconds,
            "attack_status": attack_status,
            "unauthorized_debit": unauthorized_debit,
        },
        "host": _host_metrics(),
    }


def _host_metrics() -> dict:
    """RAM/CPU de l'hôte, au mieux. Sans psutil (dépendance non requise) : indisponible, sans erreur."""
    try:
        import psutil
    except Exception:
        return {"available": False}
    memory = psutil.virtual_memory()
    return {
        "available": True,
        "ram_used_percent": memory.percent,
        "ram_available_mb": round(memory.available / 1048576),
        "cpu_percent": psutil.cpu_percent(interval=0.1),
    }


class ExerciseRunView(demo.DemoView):
    """Lance un exercice Red → Blue → Purple sur un scénario de démonstration."""

    def post(self, request, scenario_id):
        report = run_exercise(scenario_id, user=request.user)
        audit_service.record("RESILIENCE_EXERCISE_RUN", actor=Actor.from_user(request.user),
                             target_type="DEMO", target_id=scenario_id,
                             details={"resilience_score": report["metrics"]["resilience_score"],
                                      "mttd_seconds": report["metrics"]["mttd_seconds"]})
        return Response(report)
