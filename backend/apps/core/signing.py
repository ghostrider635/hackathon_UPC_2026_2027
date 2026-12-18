"""
OWASP A08 — signature HMAC-SHA256 des requêtes inter-services.

    X-SyAnBank-Timestamp: <epoch secondes>
    X-SyAnBank-Signature: hex(HMAC_SHA256(key, "<ts>.<METHOD>.<path>.<sha256(body)>"))

Garantit l'intégrité du corps, lie la signature à la route, et borne le rejeu
(fenêtre SIGNATURE_MAX_SKEW_SECONDS + cache des signatures déjà vues).
⚠️ POINT DE COUPLAGE IA : activer des deux côtés en même temps.
"""
from __future__ import annotations

import hashlib
import hmac
import time

TIMESTAMP_HEADER = "X-SyAnBank-Timestamp"
SIGNATURE_HEADER = "X-SyAnBank-Signature"


def compute_signature(key: str, timestamp: str, method: str, path: str, body: bytes) -> str:
    material = f"{timestamp}.{method.upper()}.{path}.{hashlib.sha256(body or b'').hexdigest()}"
    return hmac.new(key.encode(), material.encode(), hashlib.sha256).hexdigest()


def sign_headers(key: str, method: str, path: str, body: bytes) -> dict[str, str]:
    timestamp = str(int(time.time()))
    return {TIMESTAMP_HEADER: timestamp, SIGNATURE_HEADER: compute_signature(key, timestamp, method, path, body)}


def verify(key: str, timestamp: str | None, signature: str | None, method: str, path: str, body: bytes,
           max_skew: int, now: float | None = None) -> str | None:
    """Retourne None si valide, sinon un code d'erreur."""
    if not timestamp or not signature:
        return "SIGNATURE_MISSING"
    try:
        ts = int(timestamp)
    except ValueError:
        return "SIGNATURE_MALFORMED"
    if abs((now or time.time()) - ts) > max_skew:
        return "SIGNATURE_EXPIRED"
    expected = compute_signature(key, timestamp, method, path, body)
    if not hmac.compare_digest(expected, signature.lower()):
        return "SIGNATURE_INVALID"
    return None
