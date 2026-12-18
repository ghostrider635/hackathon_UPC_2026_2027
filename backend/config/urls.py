"""
Routage principal SyAnBank.

/health                 public
/api/auth/*             client (login/logout)
/api/client/*           client authentifié (jeton de session bancaire)
/api/actions/*          service IA (Bearer SERVICE_API_KEY)
/api/incidents*         service IA (Bearer SERVICE_API_KEY)
/api/admin/*            back-office (jeton de session d'un utilisateur staff)
/django-admin/          admin Django (debug/démo)
"""
from django.contrib import admin
from django.urls import include, path

from apps.accounts import urls as accounts_urls
from apps.actions import urls as actions_urls
from apps.backoffice import urls as backoffice_urls
from apps.core.views import health
from apps.notifications import urls as notifications_urls
from apps.security import urls as security_urls
from apps.transactions import urls as transactions_urls

client_patterns = [
    *accounts_urls.client_patterns,
    *transactions_urls.client_patterns,
    *security_urls.client_patterns,
    *notifications_urls.client_patterns,
]

urlpatterns = [
    path("health", health, name="health"),
    path("django-admin/", admin.site.urls),
    path("api/auth/", include((accounts_urls.auth_patterns, "auth"))),
    path("api/client/", include((client_patterns, "client"))),
    path("api/actions/", include((actions_urls.service_patterns, "actions"))),
    path("api/", include((security_urls.service_patterns, "service"))),
    path("api/admin/", include((backoffice_urls.admin_patterns, "backoffice"))),
]

# OWASP A10 — erreurs JSON génériques (jamais de page de debug ni de trace)
handler400 = "apps.core.exceptions.json_400"
handler403 = "apps.core.exceptions.json_403"
handler404 = "apps.core.exceptions.json_404"
handler500 = "apps.core.exceptions.json_500"
