"""Paramètres de test : SQLite en mémoire, IA simulée, événements synchrones."""
import os

os.environ.setdefault("DJANGO_SECRET_KEY", "test-secret-key")
os.environ.setdefault("DB_ENGINE", "sqlite")

from .settings import *  # noqa: E402,F401,F403

DEBUG = False
SECRET_KEY = "test-secret-key"
DATABASES = {"default": {"ENGINE": "django.db.backends.sqlite3", "NAME": ":memory:"}}
PASSWORD_HASHERS = ["django.contrib.auth.hashers.MD5PasswordHasher"]  # tests rapides uniquement

SERVICE_API_KEY = "test-service-key-0123456789abcdef0123"
AI_SERVICE_API_KEY = SERVICE_API_KEY
AI_MODE = "mock"
AI_MOCK_FAIL = False
AI_EVENTS_MODE = "sync"
RATE_LIMIT_PER_MINUTE = 0  # désactivé (testé explicitement)
TRANSFER_MAX_PER_HOUR = 100
PROTECTED_IPS = ["192.168.10.2", "::1"]
SECURE_SSL_REDIRECT = False
SESSION_COOKIE_SECURE = False
CSRF_COOKIE_SECURE = False
DJANGO_ADMIN_ENABLED = True
# Limites API larges par défaut (testées explicitement dans test_owasp_api_2023.py)
API_THROTTLE_RATES = {scope: "10000/minute" for scope in API_THROTTLE_RATES}  # noqa: F405
AI_CIRCUIT_FAILURE_THRESHOLD = 0  # disjoncteur IA désactivé par défaut en test
ADMIN_ALLOWED_IPS = []
# Indépendants du `.env` du développeur (activés explicitement par les tests qui en ont besoin)
DEMO_MODE = False
SELF_REGISTRATION_ENABLED = True
