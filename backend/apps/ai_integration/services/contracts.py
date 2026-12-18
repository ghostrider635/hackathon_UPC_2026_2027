"""
Contrats de RÉPONSE du SyAnBank AI Engine, validés strictement.
Une réponse non conforme est traitée comme une IA indisponible (fallback sûr).

⚠️ POINT DE COUPLAGE IA : voir docs/API_CONTRACT.md §3.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from decimal import Decimal, InvalidOperation
from typing import Any

import re

from apps.core.enums import ActionType, AIDecision, RiskLevel
from apps.core.utils import clean_text

_ANALYSIS_ID = re.compile(r"^[A-Za-z0-9._:\-]{1,64}$")


class AIUnavailableError(Exception):
    """IA injoignable, en timeout, en erreur HTTP, ou réponse inexploitable."""


class AIContractError(AIUnavailableError):
    """Réponse reçue mais non conforme au contrat."""


@dataclass(frozen=True)
class FraudAnalysisResult:
    analysis_id: str
    decision: str
    risk_score: Decimal
    risk_level: str
    reasons: list[str] = field(default_factory=list)
    recommended_actions: list[str] = field(default_factory=list)
    raw: dict = field(default_factory=dict)


@dataclass(frozen=True)
class CyberAnalysisResult:
    analysis_id: str
    risk_score: Decimal
    risk_level: str
    threat_type: str = ""
    recommended_actions: list[dict] = field(default_factory=list)
    raw: dict = field(default_factory=dict)


def _require(data: dict, key: str) -> Any:
    if key not in data or data[key] in (None, ""):
        raise AIContractError(f"champ obligatoire manquant : {key}")
    return data[key]


def _risk_score(value: Any) -> Decimal:
    try:
        score = Decimal(str(value)).quantize(Decimal("0.01"))
    except (InvalidOperation, ValueError) as exc:
        raise AIContractError("risk_score non numérique") from exc
    if not Decimal("0") <= score <= Decimal("100"):
        raise AIContractError("risk_score hors de [0, 100]")
    return score


def _enum(value: Any, allowed: list[str], name: str) -> str:
    if value not in allowed:
        raise AIContractError(f"{name} invalide : {value!r}")
    return value


def _str_list(value: Any, name: str) -> list[str]:
    """OWASP API10 — chaînes tierces : typées, bornées (20 × 120 car.), assainies."""
    if value is None:
        return []
    if not isinstance(value, list) or not all(isinstance(v, str) for v in value):
        raise AIContractError(f"{name} doit être une liste de chaînes")
    return [clean_text(v, 120) for v in value[:20]]


def _analysis_id(data: dict) -> str:
    value = str(_require(data, "analysis_id"))
    if not _ANALYSIS_ID.match(value):
        raise AIContractError("analysis_id mal formé")
    return value


def parse_fraud_response(data: Any) -> FraudAnalysisResult:
    if not isinstance(data, dict):
        raise AIContractError("réponse fraude non-objet")
    actions = _str_list(data.get("recommended_actions"), "recommended_actions")
    return FraudAnalysisResult(
        analysis_id=_analysis_id(data),
        decision=_enum(_require(data, "decision"), AIDecision.values, "decision"),
        risk_score=_risk_score(_require(data, "risk_score")),
        risk_level=_enum(_require(data, "risk_level"), RiskLevel.values, "risk_level"),
        reasons=_str_list(data.get("reasons"), "reasons"),
        recommended_actions=[a for a in actions if a in ActionType.values],
        raw=data,
    )


def parse_cyber_response(data: Any) -> CyberAnalysisResult:
    if not isinstance(data, dict):
        raise AIContractError("réponse cyber non-objet")
    actions = data.get("recommended_actions") or []
    if not isinstance(actions, list):
        raise AIContractError("recommended_actions doit être une liste")
    return CyberAnalysisResult(
        analysis_id=_analysis_id(data),
        risk_score=_risk_score(_require(data, "risk_score")),
        risk_level=_enum(_require(data, "risk_level"), RiskLevel.values, "risk_level"),
        threat_type=clean_text(data.get("threat_type") or "", 64),
        recommended_actions=[a for a in actions if isinstance(a, dict)][:20],
        raw=data,
    )
