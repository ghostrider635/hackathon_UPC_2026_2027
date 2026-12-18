"""
Règles déterministes du SIMULATEUR IA (aucune dépendance Django).
Partagées entre MockAIClient (in-process) et tools/mock_ai_server.py (HTTP :5001)
pour développer et tester hors ligne. Ce n'est PAS le moteur IA réel.
"""
from __future__ import annotations

import uuid
from datetime import datetime, timezone
from decimal import Decimal


def _level(score: int) -> str:
    if score < 30:
        return "LOW"
    if score < 60:
        return "MEDIUM"
    if score < 85:
        return "HIGH"
    return "CRITICAL"


FRAUD_DECISIONS = {"LOW": "ALLOW", "MEDIUM": "VERIFY", "HIGH": "SUSPEND", "CRITICAL": "REJECT"}


def analyze_fraud(payload: dict) -> dict:
    amount = Decimal(str(payload.get("amount", "0")))
    ctx = payload.get("context") or {}
    score, reasons = 5, []

    if amount >= Decimal("10000"):
        score += 60
        reasons.append("MONTANT_TRES_ELEVE")
    elif amount >= Decimal("2000"):
        score += 30
        reasons.append("MONTANT_ELEVE")
    if ctx.get("new_beneficiary") and amount >= Decimal("500"):
        score += 15
        reasons.append("NOUVEAU_BENEFICIAIRE")
    if int(ctx.get("tx_count_last_hour") or 0) >= 5:
        score += 25
        reasons.append("VELOCITE_ELEVEE")
    if Decimal(str(ctx.get("balance_ratio") or "0")) >= Decimal("0.9"):
        score += 15
        reasons.append("VIDAGE_DE_COMPTE")
    if int(ctx.get("failed_logins_24h") or 0) >= 3:
        score += 15
        reasons.append("ECHECS_CONNEXION_RECENTS")
    if ctx.get("account_monitored"):
        score += 10
        reasons.append("COMPTE_SOUS_SURVEILLANCE")

    score = min(score, 100)
    level = _level(score)
    recommended = {
        "HIGH": ["NOTIFY_ADMIN", "MONITOR_ACCOUNT"],
        "CRITICAL": ["REJECT_TRANSACTION", "RESTRICT_ACCOUNT", "NOTIFY_ADMIN"],
    }.get(level, [])
    return {
        "analysis_id": f"mock-fraud-{uuid.uuid4().hex[:12]}",
        "transaction_id": payload.get("transaction_id"),
        "decision": FRAUD_DECISIONS[level],
        "risk_score": score,
        "risk_level": level,
        "reasons": reasons or ["AUCUN_SIGNAL"],
        "recommended_actions": recommended,
        "model_version": "mock-1.0",
        "analyzed_at": datetime.now(timezone.utc).isoformat(),
    }


def analyze_cyber(payload: dict) -> dict:
    event_type = payload.get("event_type", "")
    details = payload.get("details") or {}
    score, threat, actions = 10, "NONE", []

    if event_type == "SUSPICIOUS_INPUT":
        score, threat = 80, "INJECTION_ATTEMPT"
        if payload.get("source_ip"):
            actions.append({"action_type": "RATE_LIMIT_SOURCE", "target_type": "IP", "target_id": payload["source_ip"],
                            "parameters": {"duration_minutes": 30}, "reason": "Tentative d'injection détectée"})
    elif event_type in {"LOGIN_FAILED", "ACCOUNT_LOCKED", "LOGIN_WHILE_LOCKED"}:
        failed = int(details.get("failed_count") or 0)
        score = 85 if event_type == "ACCOUNT_LOCKED" else min(20 + failed * 12, 80)
        threat = "BRUTE_FORCE" if failed >= 3 or event_type != "LOGIN_FAILED" else "LOGIN_FAILURE"
        if score >= 60 and payload.get("source_ip"):
            actions.append({"action_type": "RATE_LIMIT_SOURCE", "target_type": "IP", "target_id": payload["source_ip"],
                            "parameters": {"duration_minutes": 15}, "reason": "Brute force présumé"})
        if event_type == "ACCOUNT_LOCKED" and payload.get("customer_id"):
            actions.append({"action_type": "REVOKE_ALL_SESSIONS", "target_type": "CUSTOMER",
                            "target_id": payload["customer_id"], "reason": "Compte verrouillé après brute force"})
    elif event_type in {"RATE_LIMITED", "TRANSFER_VELOCITY"}:
        score, threat = 65, "ABUSE"

    return {
        "analysis_id": f"mock-cyber-{uuid.uuid4().hex[:12]}",
        "event_id": payload.get("event_id"),
        "risk_score": score,
        "risk_level": _level(score),
        "threat_type": threat,
        "recommended_actions": actions,
        "model_version": "mock-1.0",
    }
