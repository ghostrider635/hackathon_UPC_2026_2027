from __future__ import annotations

from typing import Any

from django.db import transaction

from apps.audit.models import GENESIS_HASH, AuditChainHead, AuditLog
from apps.core.actors import Actor
from apps.core.context import current_request_id
from apps.core.utils import redact, to_jsonable


def record(
    action: str,
    *,
    actor: Actor,
    target_type: str = "",
    target_id: Any = "",
    details: dict | None = None,
) -> AuditLog:
    """Ajoute une entrée chaînée. Les clés sensibles des `details` sont masquées."""
    with transaction.atomic():
        AuditChainHead.objects.get_or_create(pk=1)
        head = AuditChainHead.objects.select_for_update().get(pk=1)
        entry = AuditLog(
            action=action,
            actor_type=str(actor.type),
            actor_id=str(actor.id)[:64],
            target_type=str(target_type or "")[:32],
            target_id=str(target_id or "")[:64],
            request_id=(current_request_id() or "")[:64],
            ip_address=actor.ip,
            details=to_jsonable(redact(details or {})),
            prev_hash=head.last_hash,
        )
        entry.hash = entry.compute_hash()
        entry.save()
        head.last_hash = entry.hash
        head.entries += 1
        head.save(update_fields=["last_hash", "entries"])
        return entry


def verify_chain() -> dict:
    """Recalcule toute la chaîne. Retourne {valid, checked, broken_at_id}."""
    previous = GENESIS_HASH
    checked = 0
    for entry in AuditLog.objects.order_by("id").iterator(chunk_size=500):
        checked += 1
        if entry.prev_hash != previous or entry.compute_hash() != entry.hash:
            return {"valid": False, "checked": checked, "broken_at_id": entry.id}
        previous = entry.hash
    head = AuditChainHead.objects.filter(pk=1).first()
    if head and head.last_hash != previous:
        return {"valid": False, "checked": checked, "broken_at_id": None, "reason": "HEAD_MISMATCH"}
    return {"valid": True, "checked": checked, "broken_at_id": None}
