"""
Journal d'audit immuable : chaque entrée contient le hash de la précédente
(chaîne SHA-256). Toute modification a posteriori est détectable via
`audit_service.verify_chain()`. UPDATE/DELETE sont interdits côté ORM et,
sur PostgreSQL/MySQL, par trigger (migration 0002).
"""
import datetime as dt
import hashlib
import uuid

from django.core.serializers.json import DjangoJSONEncoder
from django.db import models
from django.utils import timezone

from apps.core.utils import canonical_json

GENESIS_HASH = "0" * 64


class ImmutableRecordError(Exception):
    pass


class AppendOnlyQuerySet(models.QuerySet):
    def update(self, **kwargs):
        raise ImmutableRecordError("Enregistrement append-only : mise à jour interdite")

    def delete(self):
        raise ImmutableRecordError("Enregistrement append-only : suppression interdite")


class AuditLog(models.Model):
    id = models.BigAutoField(primary_key=True)
    event_id = models.UUIDField(default=uuid.uuid4, unique=True, editable=False)
    action = models.CharField(max_length=64, db_index=True)
    actor_type = models.CharField(max_length=16)
    actor_id = models.CharField(max_length=64)
    target_type = models.CharField(max_length=32, blank=True)
    target_id = models.CharField(max_length=64, blank=True, db_index=True)
    request_id = models.CharField(max_length=64, blank=True)
    ip_address = models.GenericIPAddressField(null=True, blank=True)
    details = models.JSONField(default=dict, encoder=DjangoJSONEncoder)
    created_at = models.DateTimeField(default=timezone.now, db_index=True)
    prev_hash = models.CharField(max_length=64)
    hash = models.CharField(max_length=64, unique=True)

    objects = AppendOnlyQuerySet.as_manager()

    class Meta:
        db_table = "audit_logs"
        ordering = ["id"]

    def hash_material(self) -> str:
        return canonical_json(
            {
                "event_id": str(self.event_id),
                "action": self.action,
                "actor_type": self.actor_type,
                "actor_id": self.actor_id,
                "target_type": self.target_type,
                "target_id": self.target_id,
                "request_id": self.request_id,
                "ip_address": self.ip_address or "",
                "details": self.details,
                "created_at": self.created_at.astimezone(dt.timezone.utc).isoformat(),
            }
        )

    def compute_hash(self) -> str:
        return hashlib.sha256((self.prev_hash + self.hash_material()).encode("utf-8")).hexdigest()

    def save(self, *args, **kwargs):
        if not self._state.adding:
            raise ImmutableRecordError("AuditLog est append-only")
        super().save(*args, **kwargs)

    def delete(self, *args, **kwargs):
        raise ImmutableRecordError("AuditLog est append-only")

    def __str__(self) -> str:
        return f"#{self.id} {self.action} {self.target_type}:{self.target_id}"


class AuditChainHead(models.Model):
    """Ligne unique (pk=1) servant de verrou de sérialisation et de tête de chaîne."""

    id = models.PositiveSmallIntegerField(primary_key=True, default=1)
    last_hash = models.CharField(max_length=64, default=GENESIS_HASH)
    entries = models.PositiveBigIntegerField(default=0)

    class Meta:
        db_table = "audit_chain_head"
