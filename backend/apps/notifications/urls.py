from django.urls import path

from . import views

client_patterns = [
    path("notifications", views.ClientNotificationListView.as_view(), name="notifications"),
    path("notifications/<uuid:notification_id>/read", views.ClientNotificationReadView.as_view(), name="notification-read"),
]
