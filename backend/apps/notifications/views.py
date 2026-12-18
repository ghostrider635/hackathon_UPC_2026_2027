from rest_framework import generics
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.core.authentication import BankSessionAuthentication
from apps.core.exceptions import NotFoundError
from apps.core.permissions import IsBankClient

from .models import Notification
from .serializers import NotificationSerializer


class ClientNotificationListView(generics.ListAPIView):
    authentication_classes = [BankSessionAuthentication]
    permission_classes = [IsBankClient]
    serializer_class = NotificationSerializer

    def get_queryset(self):
        qs = Notification.objects.filter(customer=self.request.user.customer)
        if self.request.query_params.get("unread") in {"1", "true"}:
            qs = qs.filter(is_read=False)
        return qs


class ClientNotificationReadView(APIView):
    authentication_classes = [BankSessionAuthentication]
    permission_classes = [IsBankClient]

    def post(self, request, notification_id):
        updated = Notification.objects.filter(pk=notification_id, customer=request.user.customer).update(is_read=True)
        if not updated:
            raise NotFoundError("Notification introuvable")
        return Response(status=204)
