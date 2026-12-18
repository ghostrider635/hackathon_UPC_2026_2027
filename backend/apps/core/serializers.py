"""
OWASP API3:2023 — Broken Object Property Level Authorization (mass assignment).

Toute propriété non déclarée dans un sérialiseur d'ENTRÉE est refusée (400) au lieu
d'être ignorée en silence : un client ne peut pas tenter de positionner `status`,
`balance`, `is_staff`, `risk_score`… et la tentative est visible.
"""
from rest_framework import serializers


class StrictInputSerializer(serializers.Serializer):
    def to_internal_value(self, data):
        if isinstance(data, dict):
            unknown = sorted(set(data) - set(self.fields))
            if unknown:
                raise serializers.ValidationError({key: "Propriété non autorisée" for key in unknown})
        return super().to_internal_value(data)
