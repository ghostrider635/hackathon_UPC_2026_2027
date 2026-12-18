from django.urls import path

from . import views

service_patterns = [
    path("execute", views.ExecuteActionView.as_view(), name="execute"),
    path("<str:action_id>", views.ActionDetailView.as_view(), name="detail"),
]
