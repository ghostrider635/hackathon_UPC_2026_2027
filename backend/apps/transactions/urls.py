from django.urls import path

from . import views

client_patterns = [
    path("transfers", views.TransferCollectionView.as_view(), name="transfers"),
    path("transfers/<uuid:transaction_id>", views.TransferDetailView.as_view(), name="transfers-detail"),
    path("accounts/<uuid:account_id>/transactions", views.AccountTransactionListView.as_view(), name="account-transactions"),
]
