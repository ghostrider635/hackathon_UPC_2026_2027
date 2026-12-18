from rest_framework import generics
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.core.authentication import ServiceAPIKeyAuthentication
from apps.core.permissions import IsService
from apps.core.throttling import AgentActionThrottle, IdentityRateThrottle

from .models import AgentAction
from .serializers import ActionExecuteSerializer, AgentActionSerializer
from .services import action_service


class ExecuteActionView(APIView):
    """POST /api/actions/execute — appelé par le moteur IA (Bearer SERVICE_API_KEY)."""

    authentication_classes = [ServiceAPIKeyAuthentication]
    permission_classes = [IsService]
    throttle_classes = [IdentityRateThrottle, AgentActionThrottle]

    def post(self, request):
        serializer = ActionExecuteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        action, replayed = action_service.execute(action_service.ActionRequest(**serializer.validated_data))
        headers = {"Idempotent-Replayed": "true"} if replayed else {}
        return Response(AgentActionSerializer(action).data, status=200, headers=headers)


class ActionDetailView(generics.RetrieveAPIView):
    """GET /api/actions/{action_id} — état d'une action (réconciliation côté IA)."""

    authentication_classes = [ServiceAPIKeyAuthentication]
    permission_classes = [IsService]
    serializer_class = AgentActionSerializer
    queryset = AgentAction.objects.all()
    lookup_field = "action_id"
