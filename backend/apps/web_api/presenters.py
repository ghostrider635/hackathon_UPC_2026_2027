"""
Presenters : projection des modèles backend vers les DTO JSON attendus par le frontend
(`frontend/src/features/*/infrastructure/dto/*.dto.ts`, validés par Zod côté client).

Règles :
* aucune donnée inventée : chaque champ est lu ou dérivé de l'état réel en base ;
* aucune donnée d'un autre client : un virement REÇU ne révèle ni le score, ni la décision IA,
  ni l'incident de l'émetteur ;
* identifiants lisibles : références métier (`TX-…`, `INC-…`, `CUS-…`) quand elles existent.
"""
from __future__ import annotations

from collections import defaultdict
from collections.abc import Iterable

from django.db.models import Q
from django.utils import timezone

from apps.accounts.models import Account, BankSession, Beneficiary, Merchant
from apps.actions.models import AgentAction
from apps.ai_integration.models import AIAnalysis
from apps.core.enums import (
    AccountStatus,
    AnalysisType,
    IncidentStatus,
    NotificationRecipient,
    RiskLevel,
    SessionStatus,
    TransactionStatus,
    VerificationStatus,
)
from apps.core.utils import clean_text
from apps.notifications.models import Notification
from apps.security.models import Incident, SecurityEvent, Verification
from apps.transactions.models import Transaction

# --------------------------------------------------------------------------- #
# Correspondance des statuts (backend -> frontend)
# --------------------------------------------------------------------------- #
_TX_STATUS = {TransactionStatus.COMPLETED: "EXECUTED", TransactionStatus.FAILED: "REJECTED"}

#: filtre frontend -> statuts backend
TX_STATUS_FILTER = {
    "EXECUTED": [TransactionStatus.COMPLETED],
    "APPROVED": [TransactionStatus.COMPLETED],
    "REJECTED": [TransactionStatus.REJECTED, TransactionStatus.FAILED],
    "SUSPENDED": [TransactionStatus.SUSPENDED],
    "PENDING_ANALYSIS": [TransactionStatus.PENDING_ANALYSIS],
    "PENDING_VERIFICATION": [TransactionStatus.PENDING_VERIFICATION],
}

_INCIDENT_STATUS = {IncidentStatus.FALSE_POSITIVE: "RESOLVED"}

#: filtre frontend -> statuts backend
INCIDENT_STATUS_FILTER = {
    "OPEN": [IncidentStatus.OPEN],
    "INVESTIGATING": [IncidentStatus.INVESTIGATING],
    "CONTAINED": [IncidentStatus.CONTAINED],
    "RESOLVED": [IncidentStatus.RESOLVED, IncidentStatus.FALSE_POSITIVE],
    "ESCALATED": [],  # statut propre au moteur IA : jamais posé par la banque
}

AGENT_DECISIONS = {"ALLOW", "VERIFY", "SUSPEND", "REJECT", "CONTAIN", "MONITOR", "ADAPT", "ESCALATE"}


def web_tx_status(status: str) -> str:
    return _TX_STATUS.get(status, status)


def _iso(value):
    return value.isoformat() if value else None


def _text(value, max_length: int = 500):
    """Texte affichable : nettoyé (contrôles, balises) — le frontend refuse tout balisage."""
    cleaned = clean_text(value, max_length, allow_newlines=True) if value else ""
    return cleaned or None


# --------------------------------------------------------------------------- #
# Utilisateur, comptes, bénéficiaires
# --------------------------------------------------------------------------- #
def _customer(user):
    return getattr(user, "customer", None)


def user_public_id(user) -> str:
    customer = _customer(user)
    return customer.customer_ref if customer else f"ADM-{user.pk}"


def user_dto(user) -> dict:
    customer = _customer(user)
    full_name = customer.full_name if customer else (user.get_full_name() or user.username)
    return {
        "id": user_public_id(user),
        "full_name": _text(full_name, 150) or user.username,
        "email": user.email or "",
        "username": user.username,
        "role": "ADMIN" if user.is_staff else "CLIENT",
        "status": "ACTIVE" if user.is_active else "DISABLED",
        "country": (customer.country or None) if customer else None,
        "city": (customer.city or None) if customer else None,
    }


def account_risk_level(account: Account) -> str:
    """Niveau de risque d'un compte, dérivé de son état réel (statut et surveillance)."""
    if account.status == AccountStatus.BLOCKED:
        return RiskLevel.CRITICAL
    if account.status == AccountStatus.RESTRICTED:
        return RiskLevel.HIGH
    if account.monitoring_active():
        return RiskLevel.MEDIUM
    return RiskLevel.LOW


def account_dto(account: Account) -> dict:
    return {
        "id": str(account.pk),
        "account_number": account.account_number,
        "label": _text(account.label, 64),
        "balance": str(account.balance),
        "currency": account.currency,
        "status": account.status,
        "risk_level": account_risk_level(account),
        "updated_at": _iso(account.updated_at),
    }


def beneficiary_dto(beneficiary: Beneficiary) -> dict:
    account = beneficiary.account
    return {
        "id": str(beneficiary.pk),
        "alias": _text(beneficiary.alias, 64) or account.account_number,
        "account_number": account.account_number,
        "holder_name": _text(account.customer.full_name, 150) or "—",
        "currency": account.currency,
        "status": beneficiary.status,
        "created_at": _iso(beneficiary.created_at),
    }


# --------------------------------------------------------------------------- #
# Transactions
# --------------------------------------------------------------------------- #
def transaction_queryset():
    return Transaction.objects.select_related(
        "source_account__customer", "destination_account__customer"
    )


def present_transactions(transactions: Iterable[Transaction], viewer=None) -> list[dict]:
    """`viewer` = Customer pour la vue client (sens DEBIT/CREDIT, confidentialité), None pour l'admin."""
    txs = list(transactions)
    if not txs:
        return []
    ids = [t.pk for t in txs]
    dest_ids = {t.destination_account_id for t in txs}

    merchants = dict(Merchant.objects.filter(account_id__in=dest_ids).values_list("account_id", "name"))
    incidents: dict = {}
    for tx_id, ref in (Incident.objects.filter(transaction_id__in=ids)
                       .order_by("created_at").values_list("transaction_id", "reference")):
        incidents.setdefault(tx_id, ref)
    denied = set(Verification.objects.filter(transaction_id__in=ids, status=VerificationStatus.DENIED)
                 .values_list("transaction_id", flat=True))
    beneficiaries = {}
    if viewer is not None:
        beneficiaries = dict(Beneficiary.objects.filter(customer=viewer, account_id__in=dest_ids)
                             .values_list("account_id", "id"))

    return [_transaction_dto(t, viewer, merchants, incidents, denied, beneficiaries) for t in txs]


def present_transaction(tx: Transaction, viewer=None) -> dict:
    tx = transaction_queryset().get(pk=tx.pk)
    return present_transactions([tx], viewer)[0]


def _transaction_dto(tx, viewer, merchants, incidents, denied, beneficiaries) -> dict:
    source, destination = tx.source_account, tx.destination_account
    credit = (
        viewer is not None and destination.customer_id == viewer.pk and source.customer_id != viewer.pk
    )
    own = destination if credit else source
    merchant_name = merchants.get(destination.pk)
    holder = merchant_name or destination.customer.full_name
    counterparty = source.customer.full_name if credit else holder

    parts = [str(r) for r in (tx.decision_reasons or []) if r]
    if tx.failure_reason:  # ex. contrôle bancaire final refusé après un ALLOW de l'IA
        parts.append(tx.failure_reason)
    reasons = "; ".join(parts)
    dto = {
        "id": tx.reference,
        "account_id": str(own.pk),
        "account_number": own.account_number,
        "beneficiary_id": str(beneficiaries[destination.pk]) if destination.pk in beneficiaries and not credit else None,
        "counterparty": _text(counterparty, 150),
        "holder_name": _text(holder, 150),
        "description": _text(tx.description, 140),
        "amount": str(tx.amount),
        "currency": tx.currency,
        "transaction_type": tx.type,
        "channel": tx.channel,
        "direction": "CREDIT" if credit else "DEBIT",
        "status": web_tx_status(tx.status),
        "risk_level": tx.risk_level or None,
        "ai_decision": tx.ai_decision or None,
        "ai_reason": _text(reasons, 500),
        "incident_id": incidents.get(tx.pk),
        "fraud_confirmed": tx.pk in denied,
        "created_at": _iso(tx.created_at),
        "updated_at": _iso(tx.updated_at),
    }
    if credit:  # confidentialité : l'analyse de sécurité appartient à l'émetteur
        dto.update({"risk_level": None, "ai_decision": None, "ai_reason": None, "incident_id": None,
                    "fraud_confirmed": False})
    return dto


# --------------------------------------------------------------------------- #
# Centre de sécurité (client)
# --------------------------------------------------------------------------- #
_NOTIFICATION_TYPES = {
    "VERIFICATION": "VERIFICATION",
    "TRANSACTION": "TRANSACTION",
    "SECURITY_EVENT": "SECURITY",
    "INCIDENT": "SECURITY",
    "CUSTOMER": "SECURITY",
    "ACCOUNT": "SECURITY",
}


def notification_dto(n: Notification) -> dict:
    if n.recipient_type == NotificationRecipient.ADMIN:
        kind = "ADMIN"
    else:
        kind = _NOTIFICATION_TYPES.get(n.related_type)
        if kind is None:
            kind = "SECURITY" if n.severity in (RiskLevel.HIGH, RiskLevel.CRITICAL) else "INFO"
    return {
        "id": str(n.pk),
        "title": _text(n.title, 150) or "Notification",
        "message": _text(n.message, 1000) or "",
        "type": kind,
        "is_read": n.is_read,
        "created_at": _iso(n.created_at),
    }


def device_label(user_agent: str) -> str | None:
    ua = user_agent or ""
    if not ua:
        return None
    browser = next((name for token, name in (("Edg/", "Edge"), ("OPR/", "Opera"), ("Firefox/", "Firefox"),
                                             ("Chrome/", "Chrome"), ("Safari/", "Safari")) if token in ua), "Navigateur")
    system = next((name for token, name in (("Android", "Android"), ("iPhone", "iOS"), ("iPad", "iPadOS"),
                                            ("Windows", "Windows"), ("Mac OS", "macOS"), ("Linux", "Linux"))
                   if token in ua), "Système inconnu")
    return f"{browser} · {system}"


def session_dto(session: BankSession, current_id=None) -> dict:
    status = session.status
    if status == SessionStatus.ACTIVE and session.expires_at <= timezone.now():
        status = SessionStatus.EXPIRED
    return {
        "id": str(session.pk),
        "ip_address": session.ip_address,
        "device_id": session.device_id or None,
        "device_label": device_label(session.user_agent),
        "country": None,  # pas de géolocalisation IP côté banque
        "status": status,
        "created_at": _iso(session.created_at),
        "expires_at": _iso(session.expires_at),
        "revoked_at": _iso(session.revoked_at),
        "current": current_id is not None and session.pk == current_id,
    }


def present_verifications(verifications: Iterable[Verification], viewer) -> list[dict]:
    items = [v for v in verifications if v.transaction_id]
    if not items:
        return []
    txs = {t["id"]: t for t in present_transactions(
        transaction_queryset().filter(pk__in=[v.transaction_id for v in items]), viewer)}
    refs = dict(Transaction.objects.filter(pk__in=[v.transaction_id for v in items]).values_list("pk", "reference"))
    out = []
    for v in items:
        tx = txs.get(refs.get(v.transaction_id))
        out.append({
            "id": str(v.pk),
            "transaction_id": refs.get(v.transaction_id, ""),
            "incident_id": tx["incident_id"] if tx else None,
            "status": v.status,
            "expires_at": _iso(v.expires_at),
            "responded_at": _iso(v.responded_at),
            "created_at": _iso(v.created_at),
            "transaction": {
                "id": tx["id"], "amount": tx["amount"], "currency": tx["currency"],
                "counterparty": tx["counterparty"], "transaction_type": tx["transaction_type"],
                "status": tx["status"], "ai_reason": tx["ai_reason"], "created_at": tx["created_at"],
            } if tx else None,
        })
    return out


# --------------------------------------------------------------------------- #
# Back-office : incidents, actions, décisions IA, événements
# --------------------------------------------------------------------------- #
def incident_queryset():
    return Incident.objects.select_related("customer", "transaction", "security_event")


def present_incidents(incidents: Iterable[Incident]) -> list[dict]:
    items = list(incidents)
    counts = defaultdict(int)
    for ref in AgentAction.objects.filter(incident_ref__in=[i.reference for i in items]).values_list(
        "incident_ref", flat=True
    ):
        counts[ref] += 1
    return [incident_dto(i, counts[i.reference]) for i in items]


def incident_dto(incident: Incident, actions_count: int | None = None) -> dict:
    if actions_count is None:
        actions_count = AgentAction.objects.filter(incident_ref=incident.reference).count()
    reason = incident.title + (f" — {incident.description}" if incident.description else "")
    event = incident.security_event
    return {
        "id": incident.reference,
        "user_id": incident.customer.customer_ref if incident.customer else None,
        "user_name": _text(incident.customer.full_name, 150) if incident.customer else None,
        "transaction_id": incident.transaction.reference if incident.transaction else None,
        "session_id": str(event.session_id) if event and event.session_id else None,
        "incident_type": event.event_type if event else incident.incident_type,
        "severity": incident.risk_level,
        "status": _INCIDENT_STATUS.get(incident.status, incident.status),
        "ai_reason": _text(reason, 1000),
        "created_at": _iso(incident.created_at),
        "resolved_at": _iso(incident.resolved_at),
        "actions_count": actions_count,
    }


def action_dto(action: AgentAction) -> dict:
    message = action.error_message
    if not message and action.status == "SUCCESS":
        message = "Action exécutée ; état réel de la cible relu et vérifié." if action.verified else "Action exécutée."
    return {
        "id": action.action_id,
        "incident_id": action.incident_ref or "",
        "agent_name": action.requested_by or "ai-engine",
        "action_type": action.action_type,
        "target_type": action.target_type,
        "target_id": action.target_id,
        "reason": _text(action.reason, 500),
        "status": action.status,
        "verified": action.verified,
        "message": _text(message, 500),
        "error_code": action.error_code or None,
        "created_at": _iso(action.created_at),
        "verified_at": _iso(action.completed_at) if action.verified else None,
    }


def event_dto(event: SecurityEvent) -> dict:
    return {
        "id": str(event.pk),
        "event_type": event.event_type,
        "ip_address": event.source_ip,
        "country": None,
        "details": event.details or None,  # déjà expurgé à l'enregistrement
        "severity": event.severity,
        "created_at": _iso(event.created_at),
    }


def _cyber_decision(analysis: AIAnalysis, payload: dict) -> str:
    declared = str(payload.get("decision") or "").upper()
    if declared in AGENT_DECISIONS:
        return declared
    return "CONTAIN" if analysis.risk_level in (RiskLevel.HIGH, RiskLevel.CRITICAL) else "MONITOR"


def present_decisions(analyses: Iterable[AIAnalysis]) -> list[dict]:
    """Flux des décisions IA réellement reçues (analyses réussies uniquement)."""
    items = [a for a in analyses if a.succeeded and (a.transaction_id or a.security_event_id)]
    if not items:
        return []
    tx_ids = {a.transaction_id for a in items if a.transaction_id}
    ev_ids = {a.security_event_id for a in items if a.security_event_id}
    incident_by_tx, incident_by_ev = {}, {}
    for tx_id, ev_id, ref in Incident.objects.filter(
        Q(transaction_id__in=tx_ids) | Q(security_event_id__in=ev_ids)
    ).order_by("created_at").values_list("transaction_id", "security_event_id", "reference"):
        if tx_id:
            incident_by_tx.setdefault(tx_id, ref)
        if ev_id:
            incident_by_ev.setdefault(ev_id, ref)

    tx_refs = dict(Transaction.objects.filter(pk__in=tx_ids).values_list("pk", "reference"))
    target_keys = {str(t) for t in tx_ids} | set(tx_refs.values())
    actions_by_target, actions_by_incident = defaultdict(list), defaultdict(list)
    for action in AgentAction.objects.filter(
        Q(target_type="TRANSACTION", target_id__in=target_keys)
        | Q(incident_ref__in=set(incident_by_ev.values()) | set(incident_by_tx.values()))
    ).order_by("created_at"):
        actions_by_target[action.target_id].append(action)
        if action.incident_ref:
            actions_by_incident[action.incident_ref].append(action)

    out = []
    for a in items:
        payload = a.response_payload if isinstance(a.response_payload, dict) else {}
        if a.analysis_type == AnalysisType.FRAUD and a.transaction_id:
            subject_type, subject_id = "TRANSACTION", tx_refs.get(a.transaction_id, str(a.transaction_id))
            incident = incident_by_tx.get(a.transaction_id)
            decision = a.decision if a.decision in AGENT_DECISIONS else "MONITOR"
            related = actions_by_target.get(str(a.transaction_id), []) + actions_by_target.get(subject_id, [])
            agent, recommended = "fraud_agent", [x for x in payload.get("recommended_actions") or [] if isinstance(x, str)]
        else:
            subject_type, subject_id = "SECURITY_EVENT", str(a.security_event_id)
            incident = incident_by_ev.get(a.security_event_id)
            decision = _cyber_decision(a, payload)
            related = actions_by_incident.get(incident, []) if incident else []
            agent = "cyber_agent"
            recommended = [x.get("action_type") for x in payload.get("recommended_actions") or []
                           if isinstance(x, dict) and isinstance(x.get("action_type"), str)]
        reasons = [str(r) for r in payload.get("reasons") or [] if isinstance(r, str)]
        threat = payload.get("threat_type") if isinstance(payload.get("threat_type"), str) else None
        out.append({
            "id": str(a.pk),
            "created_at": _iso(a.created_at),
            "agent": agent,
            "incident_id": incident,
            "subject_type": subject_type,
            "subject_id": subject_id,
            "decision": decision,
            "threat_type": _text(threat, 64),
            "risk_level": a.risk_level if a.risk_level in RiskLevel.values else RiskLevel.LOW,
            "reason": _text("; ".join(reasons) or threat or "Analyse du moteur IA", 500),
            "recommended_actions": [r for r in recommended if r][:20],
            "results": [{"action_id": x.action_id, "action_type": x.action_type, "status": x.status,
                         "verified": x.verified} for x in related][:20],
        })
    return out
