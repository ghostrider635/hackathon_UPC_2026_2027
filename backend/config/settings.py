
"""
SyAnBank — paramètres Django (monolithe modulaire).

Toute valeur sensible ou dépendante de l'environnement (IP, URL, clés, SGBD)
provient de variables d'environnement (`.env` à la racine du dépôt).
"""
from __future__ import annotations

import os
from decimal import Decimal
from pathlib import Path

from django.core.exceptions import ImproperlyConfigured
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent  # backend/
ROOT_DIR = BASE_DIR.parent  # racine du dépôt

load_dotenv(ROOT_DIR / ".env")


# --------------------------------------------------------------------------- #
# Helpers de lecture d'environnement
# --------------------------------------------------------------------------- #
def env(name: str, default: str | None = None) -> str | None:
    value = os.environ.get(name)
    return value if value not in (None, "") else default


def env_bool(name: str, default: bool = False) -> bool:
    value = env(name)
    if value is None:
        return default
    return value.strip().lower() in {"1", "true", "yes", "on"}


def env_int(name: str, default: int) -> int:
    value = env(name)
    return int(value) if value is not None else default


def env_float(name: str, default: float) -> float:
    value = env(name)
    return float(value) if value is not None else default


def env_list(name: str, default: str = "") -> list[str]:
    raw = env(name, default) or ""
    return [item.strip() for item in raw.split(",") if item.strip()]


# --------------------------------------------------------------------------- #
# Django core
# --------------------------------------------------------------------------- #
DEBUG = env_bool("DJANGO_DEBUG", False)

SECRET_KEY = env("DJANGO_SECRET_KEY")
if not SECRET_KEY:
    if DEBUG:
        SECRET_KEY = "dev-only-insecure-secret-key-change-me"
    else:
        raise ImproperlyConfigured("DJANGO_SECRET_KEY est obligatoire lorsque DJANGO_DEBUG=false")

ALLOWED_HOSTS = env_list("DJANGO_ALLOWED_HOSTS", "localhost,127.0.0.1")

INSTALLED_APPS = [
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    "rest_framework",
    "corsheaders",
    # Modules métier SyAnBank (ordre = sens des dépendances)
    "apps.core",
    "apps.audit",
    "apps.accounts",
    "apps.notifications",
    "apps.security",
    "apps.ai_integration",
    "apps.transactions",
    "apps.actions",
    "apps.backoffice",
    "apps.web_api",
]

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "corsheaders.middleware.CorsMiddleware",
    "apps.core.middleware.request_id.RequestIdMiddleware",
    "apps.core.middleware.security_headers.SecurityHeadersMiddleware",
    "apps.core.middleware.security.AdminSurfaceMiddleware",
    "apps.core.middleware.security.IPRateLimitMiddleware",
    "apps.core.middleware.security.SuspiciousInputMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

ROOT_URLCONF = "config.urls"
WSGI_APPLICATION = "config.wsgi.application"
ASGI_APPLICATION = "config.asgi.application"
APPEND_SLASH = False

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ],
        },
    },
]

# --------------------------------------------------------------------------- #
# Base de données (PostgreSQL par défaut, MySQL ou SQLite possibles)
# --------------------------------------------------------------------------- #
DB_ENGINE = (env("DB_ENGINE", "postgresql") or "postgresql").lower()

if DB_ENGINE == "sqlite":
    DATABASES = {
        "default": {
            "ENGINE": "django.db.backends.sqlite3",
            "NAME": env("DB_NAME", str(ROOT_DIR / "db.sqlite3")),
            # Dev/démo : les livraisons IA asynchrones (threads) et les rappels
            # de l'IA écrivent en parallèle. IMMEDIATE + WAL + délai d'attente
            # évitent les « database is locked ». En production : PostgreSQL.
            "OPTIONS": {
                "timeout": env_int("SQLITE_TIMEOUT_SECONDS", 20),
                "transaction_mode": "IMMEDIATE",
                "init_command": "PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL;",
            },
        }
    }
elif DB_ENGINE in {"postgresql", "postgres"}:
    DATABASES = {
        "default": {
            "ENGINE": "django.db.backends.postgresql",
            "NAME": env("DB_NAME", "syanbank"),
            "USER": env("DB_USER", "syanbank"),
            "PASSWORD": env("DB_PASSWORD", ""),
            "HOST": env("DB_HOST", "localhost"),
            "PORT": env("DB_PORT", "5432"),
            "CONN_MAX_AGE": env_int("DB_CONN_MAX_AGE", 60),
        }
    }
elif DB_ENGINE == "mysql":
    DATABASES = {
        "default": {
            "ENGINE": "django.db.backends.mysql",
            "NAME": env("DB_NAME", "syanbank"),
            "USER": env("DB_USER", "syanbank"),
            "PASSWORD": env("DB_PASSWORD", ""),
            "HOST": env("DB_HOST", "localhost"),
            "PORT": env("DB_PORT", "3306"),
            "CONN_MAX_AGE": env_int("DB_CONN_MAX_AGE", 60),
            "OPTIONS": {
                "charset": "utf8mb4",
                "init_command": "SET sql_mode='STRICT_TRANS_TABLES'",
                "isolation_level": "read committed",
            },
        }
    }
else:
    raise ImproperlyConfigured(f"DB_ENGINE inconnu : {DB_ENGINE}")

DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

# OWASP A04 — hachage des mots de passe : Argon2id en premier, PBKDF2 en repli (migration transparente)
PASSWORD_HASHERS = [
    "django.contrib.auth.hashers.Argon2PasswordHasher",
    "django.contrib.auth.hashers.PBKDF2PasswordHasher",
    "django.contrib.auth.hashers.PBKDF2SHA1PasswordHasher",
]

AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator"},
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator", "OPTIONS": {"min_length": 10}},
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
    {"NAME": "django.contrib.auth.password_validation.NumericPasswordValidator"},
]

LANGUAGE_CODE = "fr-fr"
TIME_ZONE = env("TIME_ZONE", "Africa/Kinshasa")
USE_I18N = True
USE_TZ = True

STATIC_URL = "static/"
STATIC_ROOT = ROOT_DIR / "staticfiles"

CACHES = {
    "default": {
        "BACKEND": "django.core.cache.backends.locmem.LocMemCache",
        "LOCATION": "syanbank",
    }
}

# --------------------------------------------------------------------------- #
# API REST
# --------------------------------------------------------------------------- #
REST_FRAMEWORK = {
    # L'authentification est déclarée explicitement sur chaque vue
    # (client = jeton de session bancaire, service = SERVICE_API_KEY).
    "DEFAULT_AUTHENTICATION_CLASSES": [],
    "DEFAULT_PERMISSION_CLASSES": ["rest_framework.permissions.IsAuthenticated"],
    "DEFAULT_PARSER_CLASSES": ["apps.core.parsers.DecimalJSONParser"],
    "DEFAULT_RENDERER_CLASSES": ["rest_framework.renderers.JSONRenderer"],
    "DEFAULT_PAGINATION_CLASS": "rest_framework.pagination.PageNumberPagination",
    "PAGE_SIZE": 50,
    "EXCEPTION_HANDLER": "apps.core.exceptions.api_exception_handler",
    # OWASP API4 — plafond par identité sur toute l'API (+ scopes par flux sensible, voir vues)
    "DEFAULT_THROTTLE_CLASSES": ["apps.core.throttling.IdentityRateThrottle"],
    "COERCE_DECIMAL_TO_STRING": True,
    "UNAUTHENTICATED_USER": None,
}

# CORS — pour le frontend du collègue (dev : Vite/React/Next...)
CORS_ALLOWED_ORIGINS = env_list("CORS_ALLOWED_ORIGINS", "http://localhost:5173,http://localhost:3000,http://192.168.100.144:5173")
CORS_ALLOW_HEADERS = (
    "accept",
    "authorization",
    "content-type",
    "idempotency-key",
    "x-request-id",
    "x-device-id",
)
# Retry-After doit être exposé : sinon le navigateur ne laisse pas le frontend lire le délai d'attente (429)
CORS_EXPOSE_HEADERS = ("x-request-id", "idempotent-replayed", "retry-after", "x-api-version")

# --------------------------------------------------------------------------- #
# OWASP A02 — configuration sécurisée (en-têtes, TLS, tailles de requête)
# --------------------------------------------------------------------------- #
SECURE_CONTENT_TYPE_NOSNIFF = True
X_FRAME_OPTIONS = "DENY"
SESSION_COOKIE_HTTPONLY = True
CSRF_COOKIE_HTTPONLY = True
SESSION_COOKIE_SAMESITE = "Strict"
CSRF_COOKIE_SAMESITE = "Strict"
SECURE_REFERRER_POLICY = "no-referrer"
SECURE_CROSS_ORIGIN_OPENER_POLICY = "same-origin"
# Derrière un reverse proxy TLS : SECURE_PROXY_SSL_HEADER_ENABLED=true
if env_bool("SECURE_PROXY_SSL_HEADER_ENABLED", False):
    SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
if not DEBUG:
    SESSION_COOKIE_SECURE = env_bool("SECURE_COOKIES", True)
    CSRF_COOKIE_SECURE = env_bool("SECURE_COOKIES", True)
    SECURE_SSL_REDIRECT = env_bool("SECURE_SSL_REDIRECT", False)
    SECURE_HSTS_SECONDS = env_int("SECURE_HSTS_SECONDS", 0)
    SECURE_HSTS_INCLUDE_SUBDOMAINS = env_bool("SECURE_HSTS_INCLUDE_SUBDOMAINS", False)
    SECURE_HSTS_PRELOAD = False
# Le réseau de démo (192.168.10.0/24) est en HTTP : HTTPS/HSTS doivent être activés
# explicitement quand un TLS existe. Ces avertissements sont donc acquittés ici.
SILENCED_SYSTEM_CHECKS = env_list("SILENCED_SYSTEM_CHECKS", "security.W004,security.W008")

# OWASP A10 — bornes de ressources (anti-DoS / payloads anormaux)
DATA_UPLOAD_MAX_MEMORY_SIZE = env_int("DATA_UPLOAD_MAX_MEMORY_SIZE", 64 * 1024)
DATA_UPLOAD_MAX_NUMBER_FIELDS = 200
JSON_MAX_DEPTH = env_int("JSON_MAX_DEPTH", 8)

# OWASP API4/API6 — limites par identité et par flux métier sensible (format DRF : n/second|minute|hour|day)
API_THROTTLE_RATES = {
    "identity": env("THROTTLE_IDENTITY", "300/minute"),
    "login": env("THROTTLE_LOGIN", "10/minute"),
    "transfer": env("THROTTLE_TRANSFER", "10/minute"),
    "verification": env("THROTTLE_VERIFICATION", "10/minute"),
    "agent_action": env("THROTTLE_AGENT_ACTION", "120/minute"),
    "admin_heavy": env("THROTTLE_ADMIN_HEAVY", "6/minute"),
    "register": env("THROTTLE_REGISTER", "5/hour"),
}
# OWASP API6 — anti-énumération des numéros de compte via les virements
BENEFICIARY_LOOKUP_MAX_FAILURES = env_int("BENEFICIARY_LOOKUP_MAX_FAILURES", 10)
BENEFICIARY_LOOKUP_WINDOW_MINUTES = env_int("BENEFICIARY_LOOKUP_WINDOW_MINUTES", 60)

# OWASP A01 — surface d'administration
DJANGO_ADMIN_ENABLED = env_bool("DJANGO_ADMIN_ENABLED", DEBUG)
ADMIN_ALLOWED_IPS = env_list("ADMIN_ALLOWED_IPS", "")  # vide = toutes (à restreindre en prod)

LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "filters": {
        "request_id": {"()": "apps.core.context.RequestIdLogFilter"},
        "safe": {"()": "apps.core.context.LogInjectionFilter"},  # OWASP A05/A09
    },
    "formatters": {
        "default": {"format": "%(asctime)s %(levelname)s [%(request_id)s] %(name)s: %(message)s"},
    },
    "handlers": {
        "console": {"class": "logging.StreamHandler", "formatter": "default", "filters": ["request_id", "safe"]},
    },
    "root": {"handlers": ["console"], "level": env("LOG_LEVEL", "INFO")},
}

# --------------------------------------------------------------------------- #
# SyAnBank — intégration IA (Ordinateur 2)
# --------------------------------------------------------------------------- #
# Clé attendue sur les appels ENTRANTS (IA -> banque : /api/actions/*, /api/incidents)
SERVICE_API_KEY = env("SERVICE_API_KEY", "")
# OWASP API2 — rotation sans coupure : anciennes clés encore acceptées pendant la transition
SERVICE_API_KEYS_PREVIOUS = env_list("SERVICE_API_KEYS_PREVIOUS", "")
# Clé utilisée sur les appels SORTANTS (banque -> IA). Par défaut identique.
AI_SERVICE_API_KEY = env("AI_SERVICE_API_KEY", SERVICE_API_KEY)
AI_BASE_URL = env("AI_BASE_URL", "http://localhost:5001")
AI_MODE = (env("AI_MODE", "http") or "http").lower()  # http | mock
AI_MOCK_FAIL = env_bool("AI_MOCK_FAIL", False)  # simule une IA en panne (démo fallback)
AI_TIMEOUT_SECONDS = env_float("AI_TIMEOUT_SECONDS", 5.0)
AI_EVENT_TIMEOUT_SECONDS = env_float("AI_EVENT_TIMEOUT_SECONDS", 3.0)
AI_EVENTS_MODE = (env("AI_EVENTS_MODE", "async") or "async").lower()  # async | sync
AI_OUTBOX_MAX_ATTEMPTS = env_int("AI_OUTBOX_MAX_ATTEMPTS", 10)
# OWASP A04 — TLS vers l'IA : chemin d'un bundle CA (certificat auto-signé du LAN), sinon CA système
AI_TLS_CA_BUNDLE = env("AI_TLS_CA_BUNDLE")
# OWASP A08 — signature HMAC des requêtes inter-services (anti-altération / anti-rejeu)
AI_SIGN_REQUESTS = env_bool("AI_SIGN_REQUESTS", False)  # sortant : banque -> IA
REQUIRE_SIGNED_SERVICE_REQUESTS = env_bool("REQUIRE_SIGNED_SERVICE_REQUESTS", False)  # entrant : IA -> banque
SIGNATURE_MAX_SKEW_SECONDS = env_int("SIGNATURE_MAX_SKEW_SECONDS", 300)
# OWASP API10 — disjoncteur sur les APPELS vers l'IA (évite d'attendre un timeout à chaque virement)
AI_CIRCUIT_FAILURE_THRESHOLD = env_int("AI_CIRCUIT_FAILURE_THRESHOLD", 3)
AI_CIRCUIT_OPEN_SECONDS = env_int("AI_CIRCUIT_OPEN_SECONDS", 30)
# OWASP A06 — disjoncteur : nombre max d'actions IA par minute (limite le rayon d'impact d'une IA compromise)
AI_ACTION_MAX_PER_MINUTE = env_int("AI_ACTION_MAX_PER_MINUTE", 60)

ALL_ACTION_TYPES = [
    "REVOKE_SESSION",
    "REVOKE_ALL_SESSIONS",
    "SUSPEND_TRANSACTION",
    "REJECT_TRANSACTION",
    "RESTRICT_ACCOUNT",
    "RATE_LIMIT_SOURCE",
    "REQUEST_VERIFICATION",
    "NOTIFY_CLIENT",
    "NOTIFY_ADMIN",
    "MONITOR_ACCOUNT",
]
AI_ACTION_WHITELIST = env_list("AI_ACTION_WHITELIST", ",".join(ALL_ACTION_TYPES))
ACTION_MAX_RATE_LIMIT_MINUTES = env_int("ACTION_MAX_RATE_LIMIT_MINUTES", 1440)
ACTION_MAX_MONITOR_HOURS = env_int("ACTION_MAX_MONITOR_HOURS", 168)
# IP qui ne peuvent jamais être limitées par un agent (moteur IA, loopback, admin...)
PROTECTED_IPS = env_list("PROTECTED_IPS", "127.0.0.1,::1")

# --------------------------------------------------------------------------- #
# SyAnBank — règles métier & sécurité locales
# --------------------------------------------------------------------------- #
DEFAULT_CURRENCY = env("DEFAULT_CURRENCY", "USD")
DEFAULT_DAILY_TRANSFER_LIMIT = Decimal(env("DEFAULT_DAILY_TRANSFER_LIMIT", "10000.00"))
SESSION_TTL_MINUTES = env_int("SESSION_TTL_MINUTES", 30)
# OWASP A07 — gestion de session renforcée
ADMIN_SESSION_TTL_MINUTES = env_int("ADMIN_SESSION_TTL_MINUTES", 15)
SESSION_ABSOLUTE_TTL_HOURS = env_int("SESSION_ABSOLUTE_TTL_HOURS", 8)
MAX_ACTIVE_SESSIONS = env_int("MAX_ACTIVE_SESSIONS", 5)
ADMIN_SESSION_IP_BINDING = env_bool("ADMIN_SESSION_IP_BINDING", True)
LOGIN_IP_MAX_FAILURES = env_int("LOGIN_IP_MAX_FAILURES", 20)
LOGIN_IP_WINDOW_MINUTES = env_int("LOGIN_IP_WINDOW_MINUTES", 15)
LOGIN_MAX_ATTEMPTS = env_int("LOGIN_MAX_ATTEMPTS", 5)
LOGIN_LOCK_MINUTES = env_int("LOGIN_LOCK_MINUTES", 15)
VERIFICATION_TTL_MINUTES = env_int("VERIFICATION_TTL_MINUTES", 10)
VERIFICATION_MAX_ATTEMPTS = env_int("VERIFICATION_MAX_ATTEMPTS", 3)
DEMO_OTP_IN_NOTIFICATION = env_bool("DEMO_OTP_IN_NOTIFICATION", False)  # simule l'SMS (démo uniquement)

# --- Intégration frontend (apps.web_api) ----------------------------------- #
# Inscription en ligne : ouvre un compte courant à solde nul (jamais de fonds fictifs)
SELF_REGISTRATION_ENABLED = env_bool("SELF_REGISTRATION_ENABLED", True)
REGISTRATION_ACCOUNT_CURRENCY = env("REGISTRATION_ACCOUNT_CURRENCY", "USD")
# Taux indicatif pour agréger les montants CDF dans les indicateurs du tableau de bord (fonds protégés)
FX_CDF_PER_USD = env("FX_CDF_PER_USD", "2800")
# Mise en cache de l'état du moteur IA affiché au frontend (évite de sonder l'IA à chaque écran)
AI_HEALTH_CACHE_SECONDS = env_int("AI_HEALTH_CACHE_SECONDS", 10)
# Scénarios de démonstration /api/demo/* : désactivés par défaut, INTERDITS hors DEBUG (check E010)
DEMO_MODE = env_bool("DEMO_MODE", False)
RATE_LIMIT_PER_MINUTE = env_int("RATE_LIMIT_PER_MINUTE", 120)
TRANSFER_MAX_PER_HOUR = env_int("TRANSFER_MAX_PER_HOUR", 10)
SECURITY_BLOCK_SUSPICIOUS_INPUT = env_bool("SECURITY_BLOCK_SUSPICIOUS_INPUT", True)
SECURITY_INSPECTION_EXCLUDED_PREFIXES = env_list(
    "SECURITY_INSPECTION_EXCLUDED_PREFIXES", "/api/actions/,/api/incidents,/django-admin/"
)
USE_X_FORWARDED_FOR = env_bool("USE_X_FORWARDED_FOR", False)
