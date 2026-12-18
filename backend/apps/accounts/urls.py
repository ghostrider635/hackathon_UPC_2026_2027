from django.urls import path

from . import views

auth_patterns = [
    path("login", views.LoginView.as_view(), name="login"),
    path("logout", views.LogoutView.as_view(), name="logout"),
]

client_patterns = [
    path("me", views.MeView.as_view(), name="me"),
    path("accounts", views.AccountListView.as_view(), name="accounts"),
    path("sessions", views.SessionListView.as_view(), name="sessions"),
]
