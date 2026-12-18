"""
Routage principal SyAnBank.

/health                 public
/api/auth/*             login, register, me, logout (contrat frontend)
/api/client/*           client authentifié (contrat frontend, apps.web_api)
/api/system/status      état banque + moteur IA (client et admin)
/api/demo/*             scénarios de démonstration (DEMO_MODE uniquement)
/api/actions/*          service IA (Bearer SERVICE_API_KEY)
/api/incidents*         service IA (Bearer SERVICE_API_KEY)
/api/admin/*            back-office (jeton de session d'un utilisateur staff)
/django-admin/          admin Django (debug/démo)
"""
from django.contrib import admin
from django.urls import include, path

from apps.actions import urls as actions_urls
from apps.backoffice import urls as backoffice_urls
from apps.core.views import health
from apps.security import urls as security_urls
from apps.web_api import urls as web_urls

urlpatterns = [
    path("health", health, name="health"),
    path("django-admin/", admin.site.urls),
    path("api/auth/", include((web_urls.auth_patterns, "auth"))),
    path("api/client/", include((web_urls.client_patterns, "client"))),
    path("api/system/", include((web_urls.system_patterns, "system"))),
    path("api/demo/", include((web_urls.demo_patterns, "demo"))),
    path("api/actions/", include((actions_urls.service_patterns, "actions"))),
    path("api/", include((security_urls.service_patterns, "service"))),
    # Contrat frontend d'abord, puis les outils back-office complémentaires (audit, intégrité, comptes…)
    path("api/admin/", include((web_urls.admin_patterns + backoffice_urls.admin_patterns, "backoffice"))),
]

# OWASP A10 — erreurs JSON génériques (jamais de page de debug ni de trace)
handler400 = "apps.core.exceptions.json_400"
handler403 = "apps.core.exceptions.json_403"
handler404 = "apps.core.exceptions.json_404"
handler500 = "apps.core.exceptions.json_500"
