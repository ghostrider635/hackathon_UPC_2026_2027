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
    return {
        "error": {"code": code, "message": message, "details": details or {}},
        "request_id": getattr(request, "request_id", None) if request is not None else None,
    }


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


def api_exception_handler(exc, context):
    request = context.get("request")

    if isinstance(exc, DomainError):
        return Response(_error_body(exc.code, exc.message, exc.details, request), status=exc.status_code)

    response = exception_handler(exc, context)
    if response is not None:
        code = next((c for cls, c in _DRF_CODES.items() if isinstance(exc, cls)), "API_ERROR")
        if isinstance(exc, drf_exceptions.ValidationError):
            message, details = "Données invalides", response.data
        else:
            message = str(getattr(exc, "detail", exc))
            details = {}
        response.data = _error_body(code, message, details, request)
        return response

    logger.exception("Erreur non gérée dans l'API")
    return Response(_error_body("INTERNAL_ERROR", "Erreur interne", {}, request), status=500)
