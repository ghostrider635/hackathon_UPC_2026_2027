"""Paramètres de test : SQLite en mémoire, IA simulée, événements synchrones."""
import os

os.environ.setdefault("DJANGO_SECRET_KEY", "test-secret-key")
os.environ.setdefault("DB_ENGINE", "sqlite")

from .settings import *  # noqa: E402,F401,F403

DEBUG = False
SECRET_KEY = "test-secret-key"
DATABASES = {"default": {"ENGINE": "django.db.backends.sqlite3", "NAME": ":memory:"}}
PASSWORD_HASHERS = ["django.contrib.auth.hashers.MD5PasswordHasher"]  # tests rapides uniquement

SERVICE_API_KEY = "test-service-key"
AI_SERVICE_API_KEY = "test-service-key"
AI_MODE = "mock"
AI_MOCK_FAIL = False
AI_EVENTS_MODE = "sync"
RATE_LIMIT_PER_MINUTE = 0  # désactivé (testé explicitement)
TRANSFER_MAX_PER_HOUR = 100
PROTECTED_IPS = ["192.168.10.2", "::1"]
SECURE_SSL_REDIRECT = False
SESSION_COOKIE_SECURE = False
CSRF_COOKIE_SECURE = False
