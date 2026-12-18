from django.conf import settings
from django.db import connection
from django.utils import timezone
from rest_framework.decorators import api_view, authentication_classes, permission_classes, throttle_classes
from rest_framework.exceptions import AuthenticationFailed
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from apps.core.authentication import ServiceAPIKeyAuthentication
from apps.core.throttling import IdentityRateThrottle

VERSION = "1.0.0"


class _OptionalServiceAuth(ServiceAPIKeyAuthentication):
    """Authentification facultative : un jeton invalide donne simplement une vue publique."""

    def authenticate(self, request):
        try:
            return super().authenticate(request)
        except AuthenticationFailed:
            return None


@api_view(["GET"])
@authentication_classes([_OptionalServiceAuth])
@permission_classes([AllowAny])
@throttle_classes([IdentityRateThrottle])
def health(request):
    """
    GET /health — public : uniquement `status` (OWASP API8 : pas de divulgation de version/config).
    Détails (`checks`, version, mode IA, `?deep=1` = sonde du moteur IA) réservés au service
    authentifié (OWASP API4 : un anonyme ne peut pas déclencher d'appel sortant).
    """
    privileged = bool(getattr(request.user, "is_service", False))
    checks: dict[str, str] = {}
    try:
        with connection.cursor() as cursor:
            cursor.execute("SELECT 1")
        checks["database"] = "up"
    except Exception:  # noqa: BLE001
        checks["database"] = "down"

    if privileged and request.query_params.get("deep") in {"1", "true"}:
        from apps.ai_integration.services.ai_client import AIUnavailableError, get_ai_client

        try:
            get_ai_client().health()
            checks["ai_engine"] = "up"
        except AIUnavailableError:
            checks["ai_engine"] = "down"

    healthy = checks["database"] == "up"
    if not privileged:
        return Response({"status": "ok" if healthy else "down"}, status=200 if healthy else 503)
    return Response(
        {
            "status": "ok" if healthy and checks.get("ai_engine", "up") == "up" else ("degraded" if healthy else "down"),
            "service": "syanbank-backend",
            "version": VERSION,
            "ai_mode": settings.AI_MODE,
            "time": timezone.now().isoformat(),
            "checks": checks,
        },
        status=200 if healthy else 503,
    )
