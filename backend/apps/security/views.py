from rest_framework import generics
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.models import Customer
from apps.core.actors import Actor
from apps.core.authentication import ServiceAPIKeyAuthentication
from apps.core.enums import Origin
from apps.core.exceptions import NotFoundError
from apps.core.permissions import IsService
from apps.core.utils import clean_text
from apps.transactions.models import Transaction

from .models import Incident, SecurityEvent
from .serializers import IncidentCreateSerializer, IncidentSerializer
from .services import security_service


# --------------------------------------------------------------------------- #
# Service (moteur IA)
# --------------------------------------------------------------------------- #
class ServiceIncidentCreateView(APIView):
    """POST /api/incidents — le moteur IA déclare un incident."""

    authentication_classes = [ServiceAPIKeyAuthentication]
    permission_classes = [IsService]

    def post(self, request):
        serializer = IncidentCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        def _get(model, key, label):
            if not data.get(key):
                return None
            obj = model.objects.filter(pk=data[key]).first()
            if obj is None:
                raise NotFoundError(f"{label} introuvable")
            return obj

        tx = _get(Transaction, "transaction_id", "Transaction")
        customer = _get(Customer, "customer_id", "Client") or (tx.source_account.customer if tx else None)
        incident = security_service.open_incident(
            incident_type=data["incident_type"], risk_level=data["risk_level"], origin=Origin.AI,
            # OWASP API10 — contenu produit par l'IA : assaini avant stockage / affichage back-office
            title=clean_text(data["title"], 200), description=clean_text(data["description"], 5000, allow_newlines=True), transaction_obj=tx, customer=customer,
            security_event=_get(SecurityEvent, "security_event_id", "Événement"),
            ai_analysis_id=data["ai_analysis_id"], actor=Actor.ai(),
        )
        return Response(IncidentSerializer(incident).data, status=201)


class ServiceIncidentDetailView(generics.RetrieveAPIView):
    authentication_classes = [ServiceAPIKeyAuthentication]
    permission_classes = [IsService]
    serializer_class = IncidentSerializer
    queryset = Incident.objects.all()
    lookup_field = "reference"
