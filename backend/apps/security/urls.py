from django.urls import path

from . import views

client_patterns = [
    path("verifications", views.ClientVerificationListView.as_view(), name="verifications"),
    path("verifications/<uuid:verification_id>/respond", views.ClientVerificationRespondView.as_view(), name="verification-respond"),
]

service_patterns = [
    path("incidents", views.ServiceIncidentCreateView.as_view(), name="incident-create"),
    path("incidents/<str:reference>", views.ServiceIncidentDetailView.as_view(), name="incident-detail"),
]
