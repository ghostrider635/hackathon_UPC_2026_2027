"""
OWASP A02 — contrôles de configuration exécutés au démarrage (`manage.py check`,
`runserver`, `migrate`). En production (DEBUG=false), une configuration dangereuse
est une ERREUR bloquante, pas un simple avertissement.

    python manage.py check --deploy --tag syanbank
"""
from django.conf import settings
from django.core.checks import Error, Tags, Warning, register

WEAK_MARKERS = ("change-me", "changeme", "secret", "password", "test", "dev-only", "insecure")


def _weak(value: str | None, min_length: int) -> bool:
    return not value or len(value) < min_length or any(m in value.lower() for m in WEAK_MARKERS)


@register(Tags.security, "syanbank", deploy=False)
def syanbank_security_checks(app_configs, **kwargs):
    issues = []
    prod = not settings.DEBUG

    if prod:
        if _weak(settings.SECRET_KEY, 50):
            issues.append(Error("DJANGO_SECRET_KEY faible ou par défaut.", id="syanbank.E001",
                                hint="python -c \"import secrets;print(secrets.token_urlsafe(64))\""))
        if _weak(settings.SERVICE_API_KEY, 32):
            issues.append(Error("SERVICE_API_KEY absente, trop courte (<32) ou par défaut.", id="syanbank.E002"))
        if settings.AI_SERVICE_API_KEY != settings.SERVICE_API_KEY and _weak(settings.AI_SERVICE_API_KEY, 32):
            issues.append(Error("AI_SERVICE_API_KEY faible.", id="syanbank.E003"))
        if "*" in settings.ALLOWED_HOSTS:
            issues.append(Error("ALLOWED_HOSTS ne doit pas contenir '*'.", id="syanbank.E004"))
        if settings.DEMO_OTP_IN_NOTIFICATION:
            issues.append(Error("DEMO_OTP_IN_NOTIFICATION expose l'OTP : interdit hors DEBUG.", id="syanbank.E005"))
        if settings.DEMO_MODE:
            issues.append(Error("DEMO_MODE expose /api/demo/* (scénarios d'attaque) : interdit hors DEBUG.",
                                id="syanbank.E010"))
        if settings.AI_MODE == "mock" or settings.AI_MOCK_FAIL:
            issues.append(Warning("Moteur IA simulé (AI_MODE=mock) en production.", id="syanbank.W001"))
        if settings.AI_BASE_URL.startswith("http://"):
            issues.append(Warning("AI_BASE_URL en HTTP clair : préférer HTTPS ou activer AI_SIGN_REQUESTS.",
                                  id="syanbank.W002"))
        if not settings.SECURITY_BLOCK_SUSPICIOUS_INPUT:
            issues.append(Warning("SECURITY_BLOCK_SUSPICIOUS_INPUT désactivé.", id="syanbank.W003"))
        if settings.DJANGO_ADMIN_ENABLED and not settings.ADMIN_ALLOWED_IPS:
            issues.append(Warning("Admin Django exposé sans ADMIN_ALLOWED_IPS.", id="syanbank.W004"))
        if not (settings.REQUIRE_SIGNED_SERVICE_REQUESTS and settings.AI_SIGN_REQUESTS):
            issues.append(Warning("Signature HMAC inter-services non activée (A08).", id="syanbank.W005"))

    # OWASP API7 — l'unique URL sortante est validée (schéma, pas d'identifiants ni de query)
    from urllib.parse import urlsplit

    url = urlsplit(settings.AI_BASE_URL or "")
    if url.scheme not in ("http", "https") or not url.hostname or url.username or url.password \
            or url.query or url.fragment:
        issues.append(Error("AI_BASE_URL invalide (http(s)://hôte[:port][/chemin] attendu).", id="syanbank.E007"))
    # OWASP API8 — CORS : jamais de joker
    if any(origin.strip() == "*" for origin in settings.CORS_ALLOWED_ORIGINS) \
            or getattr(settings, "CORS_ALLOW_ALL_ORIGINS", False):
        issues.append(Error("CORS ouvert à toutes les origines.", id="syanbank.E008"))
    for key in settings.SERVICE_API_KEYS_PREVIOUS:
        if prod and _weak(key, 32):
            issues.append(Error("Clé de rotation SERVICE_API_KEYS_PREVIOUS faible.", id="syanbank.E009"))

    if settings.SERVICE_API_KEY and settings.SERVICE_API_KEY == settings.SECRET_KEY:
        issues.append(Error("SERVICE_API_KEY ne doit pas réutiliser SECRET_KEY.", id="syanbank.E006"))
    return issues
