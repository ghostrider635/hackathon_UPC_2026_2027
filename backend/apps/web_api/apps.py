from django.apps import AppConfig


class WebApiConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "apps.web_api"
    label = "web_api"
    verbose_name = "Intégration frontend (couche d'adaptation)"
