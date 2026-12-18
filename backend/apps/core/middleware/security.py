"""
Protections locales — actives même si le moteur IA est indisponible :

* IPRateLimitMiddleware     : règles RATE_LIMIT_SOURCE (posées par l'IA/admin) + limite par minute.
* SuspiciousInputMiddleware : détection SQLi/XSS/traversal/commande dans les entrées.
  Seuls des INDICATEURS sont journalisés / envoyés à l'IA, jamais la valeur brute.
"""
from __future__ import annotations

import json
import logging
import time

from django.conf import settings
from django.core.cache import cache
from django.http import JsonResponse

from apps.core.enums import RateLimitScope, RiskLevel, SecurityEventType
from apps.core.utils import get_client_ip, is_sensitive_key

logger = logging.getLogger(__name__)

MAX_INSPECTED_BODY = 1024 * 1024


def _error(code: str, message: str, status: int, request, details=None, headers=None):
    response = JsonResponse(
        {"error": {"code": code, "message": message, "details": details or {}}, "request_id": getattr(request, "request_id", None)},
        status=status,
    )
    for key, value in (headers or {}).items():
        response[key] = value
    return response


class AdminSurfaceMiddleware:
    """
    OWASP A01 — réduit la surface d'administration :
    * /django-admin/ désactivé hors DEBUG (DJANGO_ADMIN_ENABLED) ;
    * /django-admin/ et /api/admin/ limités à ADMIN_ALLOWED_IPS si renseigné.
    Répond 404 (et non 403) pour ne pas révéler l'existence de la surface.
    """

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        path = request.path
        is_django_admin = path.startswith("/django-admin/")
        if is_django_admin and not settings.DJANGO_ADMIN_ENABLED:
            return _error("NOT_FOUND", "Ressource introuvable", 404, request)
        if (is_django_admin or path.startswith("/api/admin/")) and settings.ADMIN_ALLOWED_IPS:
            ip = get_client_ip(request)
            if ip not in settings.ADMIN_ALLOWED_IPS:
                from apps.security.services import security_service

                security_service.record_event_throttled(
                    f"admin-ip:{ip}", SecurityEventType.ACCESS_DENIED, RiskLevel.HIGH, ip=ip, path=path[:255],
                    details={"reason": "ADMIN_IP_NOT_ALLOWED"},
                )
                return _error("NOT_FOUND", "Ressource introuvable", 404, request)
        return self.get_response(request)


class IPRateLimitMiddleware:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        ip = get_client_ip(request)
        request.client_ip = ip
        if ip in settings.PROTECTED_IPS or request.path == "/health":
            return self.get_response(request)

        from apps.security.services import security_service

        try:
            rule = security_service.active_rate_limit_rule(RateLimitScope.IP, ip)
        except Exception:  # noqa: BLE001 — OWASP A10 : fail closed si le contrôle est indisponible
            logger.exception("Contrôle de rate limit indisponible")
            return _error("SERVICE_UNAVAILABLE", "Service temporairement indisponible", 503, request)
        if rule is not None:
            return _error(
                "RATE_LIMITED", "Source temporairement limitée", 429, request,
                details={"until": rule.expires_at.isoformat()}, headers={"Retry-After": "60"},
            )

        limit = settings.RATE_LIMIT_PER_MINUTE
        if limit > 0:
            key = f"rl:{ip}:{int(time.time() // 60)}"
            cache.add(key, 0, 70)
            try:
                count = cache.incr(key)
            except ValueError:
                cache.set(key, 1, 70)
                count = 1
            if count > limit:
                if count == limit + 1:  # un seul événement par fenêtre
                    security_service.record_event(
                        SecurityEventType.RATE_LIMITED, RiskLevel.MEDIUM, ip=ip, path=request.path,
                        details={"requests_per_minute": count, "limit": limit},
                    )
                return _error("RATE_LIMITED", "Trop de requêtes", 429, request, headers={"Retry-After": "60"})

        return self.get_response(request)


class SuspiciousInputMiddleware:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        if any(request.path.startswith(prefix) for prefix in settings.SECURITY_INSPECTION_EXCLUDED_PREFIXES):
            return self.get_response(request)

        from apps.security.services import security_service

        indicators: set[str] = set()
        fields: list[str] = []

        def inspect(field: str, value) -> None:
            if isinstance(value, dict):
                for k, v in value.items():
                    if not is_sensitive_key(k):
                        inspect(f"{field}.{k}" if field else str(k), v)
            elif isinstance(value, list):
                for item in value:
                    inspect(field, item)
            elif isinstance(value, str):
                found = security_service.detect_indicators(value)
                if found:
                    indicators.update(found)
                    fields.append(field)

        inspect("path", request.path)
        for key, values in request.GET.lists():
            if not is_sensitive_key(key):
                for value in values:
                    inspect(f"query.{key}", value)

        if request.method in {"POST", "PUT", "PATCH"} and (request.content_type or "").startswith("application/json"):
            try:
                body = request.body
                if body and len(body) <= MAX_INSPECTED_BODY:
                    inspect("body", json.loads(body))
            except (ValueError, UnicodeDecodeError):
                pass  # le parseur DRF renverra une erreur 400 propre
            except Exception:  # noqa: BLE001 (ex. RequestDataTooBig)
                logger.warning("Inspection du corps impossible", exc_info=True)

        if indicators:
            security_service.record_event(
                SecurityEventType.SUSPICIOUS_INPUT, RiskLevel.HIGH,
                ip=getattr(request, "client_ip", get_client_ip(request)), path=request.path[:255],
                details={"indicators": sorted(indicators), "fields": fields[:10], "method": request.method},
            )
            if settings.SECURITY_BLOCK_SUSPICIOUS_INPUT:
                return _error("SUSPICIOUS_INPUT", "Requête refusée par les protections de sécurité", 400, request)

        return self.get_response(request)
