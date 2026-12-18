from rest_framework import generics
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.core.actors import Actor
from apps.core.authentication import BankSessionAuthentication
from apps.core.enums import SessionStatus
from apps.core.permissions import IsBankClient
from apps.core.throttling import IdentityRateThrottle, LoginThrottle
from apps.core.utils import get_client_ip

from .models import Account
from .serializers import AccountSerializer, LoginSerializer, SessionSerializer
from .services import auth_service


class LoginView(APIView):
    """POST /api/auth/login — renvoie un jeton Bearer de session bancaire."""

    authentication_classes: list = []
    permission_classes = [AllowAny]
    throttle_classes = [IdentityRateThrottle, LoginThrottle]  # OWASP API4/API6

    def post(self, request):
        serializer = LoginSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        token, session = auth_service.login(
            username=data["username"],
            password=data["password"],
            ip=get_client_ip(request),
            user_agent=request.META.get("HTTP_USER_AGENT", ""),
            device_id=data.get("device_id") or request.META.get("HTTP_X_DEVICE_ID", ""),
        )
        user = session.user
        return Response(
            {
                "token": token,
                "token_type": "Bearer",
                "expires_at": session.expires_at,
                "session_id": session.pk,
                "user": {
                    "username": user.username,
                    "is_admin": user.is_staff,
                    "customer_ref": getattr(getattr(user, "customer", None), "customer_ref", None),
                },
            }
        )


class LogoutView(APIView):
    authentication_classes = [BankSessionAuthentication]

    def post(self, request):
        auth_service.logout(request.auth, Actor.from_user(request.user, get_client_ip(request)))
        return Response(status=204)


class MeView(APIView):
    authentication_classes = [BankSessionAuthentication]
    permission_classes = [IsBankClient]

    def get(self, request):
        customer = request.user.customer
        return Response(
            {
                "customer_id": customer.pk,
                "customer_ref": customer.customer_ref,
                "full_name": customer.full_name,
                "username": request.user.username,
                "session": SessionSerializer(request.auth).data,
            }
        )


class AccountListView(generics.ListAPIView):
    authentication_classes = [BankSessionAuthentication]
    permission_classes = [IsBankClient]
    serializer_class = AccountSerializer
    pagination_class = None

    def get_queryset(self):
        return Account.objects.filter(customer=self.request.user.customer).order_by("created_at")


class SessionListView(generics.ListAPIView):
    authentication_classes = [BankSessionAuthentication]
    permission_classes = [IsBankClient]
    serializer_class = SessionSerializer

    def get_queryset(self):
        return self.request.user.bank_sessions.filter(status=SessionStatus.ACTIVE).order_by("-created_at")
