from django.conf import settings
from django.db import connection
from django.utils import timezone
from rest_framework.decorators import api_view, authentication_classes, permission_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

VERSION = "1.0.0"


@api_view(["GET"])
@authentication_classes([])
@permission_classes([AllowAny])
def health(request):
    """GET /health — état du backend. `?deep=1` vérifie aussi le moteur IA."""
    checks: dict[str, str] = {}
    try:
        with connection.cursor() as cursor:
            cursor.execute("SELECT 1")
        checks["database"] = "up"
    except Exception:  # noqa: BLE001
        checks["database"] = "down"

    if request.query_params.get("deep") in {"1", "true"}:
        from apps.ai_integration.services.ai_client import AIUnavailableError, get_ai_client

        try:
            get_ai_client().health()
            checks["ai_engine"] = "up"
        except AIUnavailableError:
            checks["ai_engine"] = "down"

    healthy = checks["database"] == "up"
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
