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
        if not hmac.compare_digest(token.encode(), expected.encode()):
            raise AuthenticationFailed("Clé de service invalide")
        return ServicePrincipal("ai-engine"), None

    def authenticate_header(self, request) -> str:
        return 'Bearer realm="service"'


class BankSessionAuthentication(BaseAuthentication):
    def authenticate(self, request):
        token = _bearer_token(request)
        if token is None:
            return None
        from apps.accounts.services.session_service import resolve_session

        session = resolve_session(token)
        if session is None or not session.user.is_active:
            raise AuthenticationFailed("Session invalide, expirée ou révoquée")
        return session.user, session

    def authenticate_header(self, request) -> str:
        return 'Bearer realm="syanbank"'
