"""
OWASP API4:2023 (Unrestricted Resource Consumption) & API6:2023 (Sensitive Business Flows).

Limitation par IDENTITÉ (utilisateur, service) et par FLUX sensible, en complément de
la limite par IP du middleware. Les taux sont lus à chaque requête (API_THROTTLE_RATES),
donc ajustables par configuration sans redéploiement de code.
"""
from __future__ import annotations

from django.conf import settings
from rest_framework.throttling import SimpleRateThrottle

from apps.core.utils import get_client_ip


class _ConfigurableThrottle(SimpleRateThrottle):
    def get_rate(self):
        return settings.API_THROTTLE_RATES.get(self.scope)

    def identity(self, request) -> str:
        user = request.user
        if getattr(user, "is_service", False):
            return f"service:{user.name}"
        if user is not None and getattr(user, "is_authenticated", False):
            return f"user:{user.pk}"
        return f"ip:{get_client_ip(request._request)}"

    def get_cache_key(self, request, view):
        return self.cache_format % {"scope": self.scope, "ident": self.identity(request)}

    def allow_request(self, request, view):
        if not self.rate:
            return True
        allowed = super().allow_request(request, view)
        if not allowed:
            from apps.core.enums import RiskLevel, SecurityEventType
            from apps.security.services import security_service

            ident = self.identity(request)
            security_service.record_event_throttled(
                f"throttle:{self.scope}:{ident}", SecurityEventType.API_THROTTLED,
                RiskLevel.HIGH if self.scope in SENSITIVE_SCOPES else RiskLevel.MEDIUM,
                ip=get_client_ip(request._request), path=request.path[:255],
                user=request.user if getattr(request.user, "pk", None) else None,
                details={"scope": self.scope, "rate": self.rate},
            )
        return allowed


SENSITIVE_SCOPES = {"login", "transfer", "verification", "agent_action", "register"}


class IdentityRateThrottle(_ConfigurableThrottle):
    """Plafond global par identité (appliqué à toute l'API)."""

    scope = "identity"


class LoginThrottle(_ConfigurableThrottle):
    scope = "login"


class TransferThrottle(_ConfigurableThrottle):
    scope = "transfer"


class VerificationThrottle(_ConfigurableThrottle):
    scope = "verification"


class AgentActionThrottle(_ConfigurableThrottle):
    scope = "agent_action"


class RegisterThrottle(_ConfigurableThrottle):
    """Inscription en ligne : création de comptes en masse (OWASP API6)."""

    scope = "register"


class AdminHeavyThrottle(_ConfigurableThrottle):
    """Endpoints coûteux (vérification de chaîne d'audit, intégrité, flush outbox)."""

    scope = "admin_heavy"
