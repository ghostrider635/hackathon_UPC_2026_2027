"""
Deux schémas Bearer distincts, choisis par vue (jamais mélangés) :

* ServiceAPIKeyAuthentication : `Authorization: Bearer <SERVICE_API_KEY>` (moteur IA)
* BankSessionAuthentication   : `Authorization: Bearer <jeton de session>` (clients / admins)
"""
from __future__ import annotations

import hmac

from django.conf import settings
from rest_framework.authentication import BaseAuthentication, get_authorization_header
from rest_framework.exceptions import AuthenticationFailed


class ServicePrincipal:
    """Identité d'un service technique (pas un utilisateur Django)."""

    is_authenticated = True
    is_active = True
    is_staff = False
    is_service = True
    pk = None

    def __init__(self, name: str) -> None:
        self.name = name
        self.username = f"service:{name}"

    def __str__(self) -> str:
        return self.username


def _bearer_token(request) -> str | None:
    parts = get_authorization_header(request).split()
    if not parts or parts[0].lower() != b"bearer":
        return None
    if len(parts) != 2:
        raise AuthenticationFailed("En-tête Authorization invalide")
    try:
        return parts[1].decode("ascii")
    except UnicodeDecodeError as exc:
        raise AuthenticationFailed("Jeton invalide") from exc


class ServiceAPIKeyAuthentication(BaseAuthentication):
    def authenticate(self, request):
        token = _bearer_token(request)
        if token is None:
            return None
        expected = settings.SERVICE_API_KEY
        if not expected:
            raise AuthenticationFailed("Authentification inter-services non configurée (SERVICE_API_KEY)")
        # OWASP API2 — rotation : clé courante + anciennes clés tolérées pendant la transition.
        # Toutes les comparaisons sont effectuées (temps constant, pas de court-circuit).
        candidates = [expected, *settings.SERVICE_API_KEYS_PREVIOUS]
        matches = [hmac.compare_digest(token.encode(), key.encode()) for key in candidates if key]
        if not any(matches):
            raise AuthenticationFailed("Clé de service invalide")
        if not matches[0]:
            import logging

            logging.getLogger(__name__).warning("Appel de service avec une clé en fin de rotation")
        if settings.REQUIRE_SIGNED_SERVICE_REQUESTS:
            self._verify_signature(request, expected)
        return ServicePrincipal("ai-engine"), None

    @staticmethod
    def _verify_signature(request, key: str) -> None:
        """OWASP A08 — intégrité + anti-rejeu des requêtes de l'IA."""
        from django.core.cache import cache

        from apps.core import signing

        raw = request._request
        signature = raw.headers.get(signing.SIGNATURE_HEADER)
        error = signing.verify(
            key, raw.headers.get(signing.TIMESTAMP_HEADER), signature, raw.method, raw.get_full_path(), raw.body,
            settings.SIGNATURE_MAX_SKEW_SECONDS,
        )
        if error is None and not cache.add(f"sig:{signature}", 1, settings.SIGNATURE_MAX_SKEW_SECONDS * 2):
            error = "SIGNATURE_REPLAYED"
        if error:
            from apps.core.enums import RiskLevel, SecurityEventType
            from apps.core.utils import get_client_ip
            from apps.security.services import security_service

            ip = get_client_ip(raw)
            security_service.record_event_throttled(
                f"sig:{ip}:{error}", SecurityEventType.INVALID_SIGNATURE, RiskLevel.CRITICAL, ip=ip,
                path=raw.path[:255], details={"reason": error}, alert_admins=True,
            )
            raise AuthenticationFailed(f"Signature de requête invalide ({error})")

    def authenticate_header(self, request) -> str:
        return 'Bearer realm="service"'


class SessionEndedError(AuthenticationFailed):
    """401 avec un code précis (SESSION_REVOKED / SESSION_EXPIRED) : le frontend adapte son message."""

    def __init__(self, message: str, error_code: str):
        super().__init__(message)
        self.error_code = error_code


def _session_failure(raw_token: str) -> SessionEndedError:
    from django.utils import timezone

    from apps.accounts.models import BankSession
    from apps.accounts.services.session_service import hash_token
    from apps.core.enums import SessionStatus

    row = BankSession.objects.filter(token_hash=hash_token(raw_token)).values("status", "expires_at").first()
    if row is None:
        return SessionEndedError("Session invalide", "AUTHENTICATION_FAILED")
    if row["status"] == SessionStatus.REVOKED:
        return SessionEndedError("Votre session a été révoquée par mesure de sécurité", "SESSION_REVOKED")
    if row["status"] == SessionStatus.EXPIRED or row["expires_at"] <= timezone.now():
        return SessionEndedError("Votre session a expiré", "SESSION_EXPIRED")
    return SessionEndedError("Session invalide", "AUTHENTICATION_FAILED")


class BankSessionAuthentication(BaseAuthentication):
    def authenticate(self, request):
        token = _bearer_token(request)
        if token is None:
            return None
        from apps.accounts.services.session_service import resolve_session

        from apps.core.utils import get_client_ip

        session = resolve_session(
            token, ip=get_client_ip(request._request), user_agent=request.META.get("HTTP_USER_AGENT", "")
        )
        if session is None:
            raise _session_failure(token)
        if not session.user.is_active:
            raise SessionEndedError("Compte désactivé", "SESSION_REVOKED")
        return session.user, session

    def authenticate_header(self, request) -> str:
        return 'Bearer realm="syanbank"'
