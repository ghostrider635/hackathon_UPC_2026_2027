"""Utilitaires transverses : IP client, hachage, empreintes, minimisation des données."""
from __future__ import annotations

import hashlib
import json
import re
import uuid
from typing import Any

from django.conf import settings
from django.core.serializers.json import DjangoJSONEncoder


def get_client_ip(request) -> str:
    if getattr(settings, "USE_X_FORWARDED_FOR", False):
        forwarded = request.META.get("HTTP_X_FORWARDED_FOR")
        if forwarded:
            return forwarded.split(",")[0].strip()
    return request.META.get("REMOTE_ADDR") or "0.0.0.0"


def sha256_hex(value: str) -> str:
    return hashlib.sha256(value.encode("utf-8")).hexdigest()


def to_jsonable(data: Any) -> Any:
    """Normalise Decimal/UUID/datetime en types JSON natifs (stable pour le hachage)."""
    return json.loads(json.dumps(data, cls=DjangoJSONEncoder))


def canonical_json(data: Any) -> str:
    return json.dumps(data, sort_keys=True, separators=(",", ":"), cls=DjangoJSONEncoder, ensure_ascii=False)


def fingerprint(data: Any) -> str:
    return sha256_hex(canonical_json(data))


_CONTROL_CHARS = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f\u202a-\u202e\u2066-\u2069]")


def clean_text(value, max_length: int, *, allow_newlines: bool = False) -> str:
    """
    OWASP API10 — assainit un texte reçu d'une API tierce (IA) avant stockage/affichage :
    caractères de contrôle et de bidi-override retirés, balises neutralisées, longueur bornée.
    """
    text = str(value if value is not None else "")
    text = _CONTROL_CHARS.sub("", text)
    if not allow_newlines:
        text = text.replace("\r", " ").replace("\n", " ")
    text = text.replace("<", "‹").replace(">", "›")
    return text[:max_length].strip()


def mask_account_number(number: str) -> str:
    if not number:
        return ""
    return "*" * max(len(number) - 4, 0) + number[-4:]


def parse_uuid(value: Any) -> uuid.UUID | None:
    try:
        return uuid.UUID(str(value))
    except (ValueError, TypeError, AttributeError):
        return None


# ----------------------------------------------------------------------------- #
# Minimisation des données : aucune donnée d'authentification ne doit sortir.
# ----------------------------------------------------------------------------- #
SENSITIVE_EXACT_KEYS = {
    "password", "pwd", "pin", "otp", "code", "otp_code", "verification_code",
    "token", "access_token", "refresh_token", "session_token", "token_hash", "code_hash",
    "secret", "api_key", "apikey", "authorization", "cookie", "csrf",
    "sql", "raw_sql", "query", "raw_query", "raw_body", "body",
    "cvv", "card_number", "iban_full",
}
SENSITIVE_SUBSTRINGS = ("password", "passwd", "secret", "token", "otp", "api_key", "authorization", "credential")


def is_sensitive_key(key: str) -> bool:
    lowered = str(key).lower()
    return lowered in SENSITIVE_EXACT_KEYS or any(part in lowered for part in SENSITIVE_SUBSTRINGS)


def find_sensitive_keys(data: Any, path: str = "") -> list[str]:
    found: list[str] = []
    if isinstance(data, dict):
        for key, value in data.items():
            current = f"{path}.{key}" if path else str(key)
            if is_sensitive_key(key):
                found.append(current)
            found.extend(find_sensitive_keys(value, current))
    elif isinstance(data, (list, tuple)):
        for index, item in enumerate(data):
            found.extend(find_sensitive_keys(item, f"{path}[{index}]"))
    return found


def redact(data: Any) -> Any:
    """Copie de `data` où toute valeur associée à une clé sensible est masquée."""
    if isinstance(data, dict):
        return {k: ("***" if is_sensitive_key(k) else redact(v)) for k, v in data.items()}
    if isinstance(data, (list, tuple)):
        return [redact(item) for item in data]
    return data
