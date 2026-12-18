"""
Politique d'autorisation des actions IA (whitelist + cibles + bornes des paramètres).
Une action hors politique est enregistrée FAILED / POLICY_DENIED, jamais exécutée.
"""
from __future__ import annotations

import ipaddress
from typing import Any

from django.conf import settings

from apps.core.enums import ActionType as A
from apps.core.enums import RiskLevel
from apps.core.enums import TargetType as T
from apps.core.exceptions import PolicyViolationError

ALLOWED_TARGETS: dict[str, set[str]] = {
    A.REVOKE_SESSION: {T.SESSION},
    A.REVOKE_ALL_SESSIONS: {T.CUSTOMER, T.ACCOUNT},
    A.SUSPEND_TRANSACTION: {T.TRANSACTION},
    A.REJECT_TRANSACTION: {T.TRANSACTION},
    A.RESTRICT_ACCOUNT: {T.ACCOUNT},
    A.RATE_LIMIT_SOURCE: {T.IP, T.CUSTOMER, T.ACCOUNT},
    A.REQUEST_VERIFICATION: {T.TRANSACTION},
    A.NOTIFY_CLIENT: {T.CUSTOMER, T.ACCOUNT, T.TRANSACTION},
    A.NOTIFY_ADMIN: {T.INCIDENT, T.TRANSACTION, T.ACCOUNT, T.CUSTOMER, T.SESSION, T.IP},
    A.MONITOR_ACCOUNT: {T.ACCOUNT},
}


def _int_param(params: dict, name: str, default: int, maximum: int) -> int:
    value = params.get(name, default)
    try:
        value = int(value)
    except (TypeError, ValueError) as exc:
        raise PolicyViolationError(f"Paramètre {name} invalide", code="INVALID_PARAMETER") from exc
    if not 1 <= value <= maximum:
        raise PolicyViolationError(f"Paramètre {name} hors bornes [1, {maximum}]", code="INVALID_PARAMETER")
    return value


def check(action_type: str, target_type: str, target_id: str, reason: str, parameters: dict[str, Any]) -> dict:
    """Valide la demande et retourne les paramètres normalisés."""
    if action_type not in settings.AI_ACTION_WHITELIST:
        raise PolicyViolationError(f"Action {action_type} non autorisée (whitelist)")
    if target_type not in ALLOWED_TARGETS.get(action_type, set()):
        raise PolicyViolationError(f"Cible {target_type} non autorisée pour {action_type}")
    if not (reason or "").strip():
        raise PolicyViolationError("Motif (reason) obligatoire")

    params: dict[str, Any] = {}
    if action_type == A.RATE_LIMIT_SOURCE:
        params["duration_minutes"] = _int_param(parameters, "duration_minutes", 60, settings.ACTION_MAX_RATE_LIMIT_MINUTES)
        if target_type == T.IP:
            try:
                ip = str(ipaddress.ip_address(target_id))
            except ValueError as exc:
                raise PolicyViolationError("Adresse IP invalide", code="INVALID_PARAMETER") from exc
            if ip in settings.PROTECTED_IPS:
                raise PolicyViolationError("IP protégée : limitation interdite", code="PROTECTED_TARGET")
            params["ip"] = ip
    elif action_type == A.MONITOR_ACCOUNT:
        params["duration_hours"] = _int_param(parameters, "duration_hours", 24, settings.ACTION_MAX_MONITOR_HOURS)
    elif action_type in (A.NOTIFY_CLIENT, A.NOTIFY_ADMIN):
        from apps.core.utils import clean_text

        message = clean_text(parameters.get("message") or reason, 500)  # OWASP API10
        severity = parameters.get("severity", RiskLevel.MEDIUM)
        if severity not in RiskLevel.values:
            raise PolicyViolationError("Sévérité invalide", code="INVALID_PARAMETER")
        params.update({"message": message, "severity": severity,
                       "title": clean_text(parameters.get("title") or "Alerte sécurité", 150)})
    return params
