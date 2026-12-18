from django.urls import path

from . import views

service_patterns = [
    path("incidents", views.ServiceIncidentCreateView.as_view(), name="incident-create"),
    path("incidents/<str:reference>", views.ServiceIncidentDetailView.as_view(), name="incident-detail"),
]
