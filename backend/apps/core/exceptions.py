"""Erreurs métier et format d'erreur JSON uniforme de l'API."""
from __future__ import annotations

import logging
from typing import Any

from rest_framework import exceptions as drf_exceptions
from rest_framework.response import Response
from rest_framework.views import exception_handler

logger = logging.getLogger(__name__)


class DomainError(Exception):
    status_code = 400
    code = "DOMAIN_ERROR"
    default_message = "Opération refusée"

    def __init__(
        self,
        message: str | None = None,
        *,
        code: str | None = None,
        details: dict[str, Any] | None = None,
        status_code: int | None = None,
    ) -> None:
        self.message = message or self.default_message
        if code:
            self.code = code
        if status_code:
            self.status_code = status_code
        self.details = details or {}
        super().__init__(self.message)


class NotFoundError(DomainError):
    status_code = 404
    code = "NOT_FOUND"
    default_message = "Ressource introuvable"


class PermissionDeniedError(DomainError):
    status_code = 403
    code = "FORBIDDEN"
    default_message = "Accès refusé"


class PolicyViolationError(DomainError):
    status_code = 403
    code = "POLICY_DENIED"
    default_message = "Action refusée par la politique d'autorisation"


class ConflictError(DomainError):
    status_code = 409
    code = "CONFLICT"
    default_message = "État incompatible avec l'opération"


class IdempotencyConflictError(ConflictError):
    code = "IDEMPOTENCY_CONFLICT"
    default_message = "Clé d'idempotence déjà utilisée avec une requête différente"


class BusinessRuleError(DomainError):
    status_code = 422
    code = "BUSINESS_RULE_VIOLATION"


class InsufficientFundsError(BusinessRuleError):
    code = "INSUFFICIENT_FUNDS"
    default_message = "Solde insuffisant"


class AccountNotOperationalError(BusinessRuleError):
    code = "ACCOUNT_NOT_OPERATIONAL"
    default_message = "Le compte ne permet pas cette opération"


class RateLimitedError(DomainError):
    status_code = 429
    code = "RATE_LIMITED"
    default_message = "Trop de requêtes, réessayez plus tard"


class AuthenticationError(DomainError):
    status_code = 401
    code = "AUTHENTICATION_FAILED"
    default_message = "Authentification échouée"


class AccountLockedError(DomainError):
    status_code = 423
    code = "ACCOUNT_LOCKED"
    default_message = "Accès temporairement verrouillé"


class SensitiveDataError(Exception):
    """Levée si un payload sortant vers l'IA contient une donnée interdite."""


def _error_body(code: str, message: str, details: Any, request) -> dict:
    """
    Format d'erreur uniforme. `detail` et `code` au premier niveau : compatibilité avec le frontend
    (lecture style FastAPI `{detail, code}`) ; `error{}` reste la forme canonique documentée.
    """
    return {
        "error": {"code": code, "message": message, "details": details or {}},
        "detail": message,
        "code": code,
        "request_id": getattr(request, "request_id", None) if request is not None else None,
    }


def _retry_after_seconds(details: dict) -> int:
    """Durée d'attente annoncée (en-tête Retry-After) pour une limitation métier."""
    if isinstance(details, dict):
        if isinstance(details.get("retry_after_seconds"), int):
            return max(1, details["retry_after_seconds"])
        if until := details.get("until"):
            from datetime import datetime

            from django.utils import timezone

            try:
                return max(1, int((datetime.fromisoformat(until) - timezone.now()).total_seconds()))
            except (TypeError, ValueError):
                pass
    return 60


_DRF_CODES = {
    drf_exceptions.ValidationError: "VALIDATION_ERROR",
    drf_exceptions.ParseError: "PARSE_ERROR",
    drf_exceptions.NotAuthenticated: "AUTHENTICATION_REQUIRED",
    drf_exceptions.AuthenticationFailed: "AUTHENTICATION_FAILED",
    drf_exceptions.PermissionDenied: "FORBIDDEN",
    drf_exceptions.NotFound: "NOT_FOUND",
    drf_exceptions.MethodNotAllowed: "METHOD_NOT_ALLOWED",
    drf_exceptions.Throttled: "RATE_LIMITED",
    drf_exceptions.UnsupportedMediaType: "UNSUPPORTED_MEDIA_TYPE",
}


_SENSITIVE_PREFIXES = ("/api/admin/", "/api/actions/", "/api/incidents")


def _log_access_failure(exc, request) -> None:
    """OWASP A09 — journalise les échecs d'authentification/autorisation sur les surfaces sensibles."""
    if request is None:
        return
    path = getattr(request, "path", "") or ""
    if not path.startswith(_SENSITIVE_PREFIXES):
        return
    from apps.core.enums import RiskLevel, SecurityEventType
    from apps.core.utils import get_client_ip
    from apps.security.services import security_service

    ip = get_client_ip(request)
    service_surface = path.startswith(("/api/actions/", "/api/incidents"))
    if isinstance(exc, drf_exceptions.AuthenticationFailed) and service_surface:
        event_type, severity = SecurityEventType.INVALID_SERVICE_CREDENTIALS, RiskLevel.CRITICAL
    elif isinstance(exc, (drf_exceptions.NotAuthenticated, drf_exceptions.AuthenticationFailed)):
        event_type, severity = SecurityEventType.ACCESS_DENIED, RiskLevel.MEDIUM
    else:  # PermissionDenied : utilisateur authentifié sans le rôle requis
        event_type, severity = SecurityEventType.ACCESS_DENIED, RiskLevel.HIGH
    security_service.record_event_throttled(
        f"{event_type}:{ip}", event_type, severity, ip=ip, path=path[:255],
        details={"reason": exc.__class__.__name__, "method": getattr(request, "method", "")},
        alert_admins=severity == RiskLevel.CRITICAL,
    )


def api_exception_handler(exc, context):
    request = context.get("request")

    if isinstance(exc, (drf_exceptions.NotAuthenticated, drf_exceptions.AuthenticationFailed,
                        drf_exceptions.PermissionDenied)):
        try:
            _log_access_failure(exc, request)
        except Exception:  # noqa: BLE001 — la journalisation ne doit pas masquer la réponse
            logger.exception("Journalisation d'échec d'accès impossible")

    if isinstance(exc, DomainError):
        response = Response(_error_body(exc.code, exc.message, exc.details, request), status=exc.status_code)
        if exc.status_code == 429:
            response["Retry-After"] = str(_retry_after_seconds(exc.details))
        return response

    # OWASP A10 — conditions anormales de requête : refus explicite, jamais une 500
    from django.core.exceptions import RequestDataTooBig, SuspiciousOperation

    if isinstance(exc, RequestDataTooBig):
        return Response(_error_body("PAYLOAD_TOO_LARGE", "Requête trop volumineuse", {}, request), status=413)
    if isinstance(exc, SuspiciousOperation):
        logger.warning("Requête suspecte rejetée : %s", exc.__class__.__name__)
        return Response(_error_body("BAD_REQUEST", "Requête invalide", {}, request), status=400)

    response = exception_handler(exc, context)
    if response is not None:
        code = getattr(exc, "error_code", None) or next(
            (c for cls, c in _DRF_CODES.items() if isinstance(exc, cls)), "API_ERROR"
        )
        if isinstance(exc, drf_exceptions.ValidationError):
            message, details = "Données invalides", response.data
        else:
            message = str(getattr(exc, "detail", exc))
            details = {}
        response.data = _error_body(code, message, details, request)
        return response

    logger.exception("Erreur non gérée dans l'API")
    return Response(_error_body("INTERNAL_ERROR", "Erreur interne", {}, request), status=500)


# --------------------------------------------------------------------------- #
# OWASP A10 — réponses JSON génériques hors DRF (aucune trace, aucune page HTML)
# --------------------------------------------------------------------------- #
def json_404(request, exception=None):
    from django.http import JsonResponse

    return JsonResponse(_error_body("NOT_FOUND", "Ressource introuvable", {}, request), status=404)


def json_500(request):
    from django.http import JsonResponse

    return JsonResponse(_error_body("INTERNAL_ERROR", "Erreur interne", {}, request), status=500)


def json_400(request, exception=None):
    from django.http import JsonResponse

    return JsonResponse(_error_body("BAD_REQUEST", "Requête invalide", {}, request), status=400)


def json_403(request, exception=None):
    from django.http import JsonResponse

    return JsonResponse(_error_body("FORBIDDEN", "Accès refusé", {}, request), status=403)
