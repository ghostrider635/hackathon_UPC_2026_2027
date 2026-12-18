"""
Livraison fiable des événements sortants vers l'IA (pattern Outbox).

1. L'événement est écrit en base (OutboundEvent PENDING) dans la transaction métier.
2. Après commit, il est livré (thread en mode `async`, immédiatement en mode `sync`).
3. En cas d'échec : backoff exponentiel, rejoué par `manage.py flush_outbox`
   ou `manage.py maintenance`, FAILED après AI_OUTBOX_MAX_ATTEMPTS.
"""
from __future__ import annotations

import logging
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta

from django.conf import settings
from django.db import close_old_connections, transaction
from django.utils import timezone

from apps.ai_integration.models import AIAnalysis, OutboundEvent
from apps.core.enums import (
    RISK_ORDER,
    AnalysisType,
    IncidentType,
    Origin,
    OutboundEventType,
    OutboundStatus,
    RiskLevel,
)

from . import payloads
from .ai_client import AIUnavailableError, get_ai_client

logger = logging.getLogger(__name__)

LEASE_SECONDS = 60
_executor: ThreadPoolExecutor | None = None


def _get_executor() -> ThreadPoolExecutor:
    global _executor
    if _executor is None:
        _executor = ThreadPoolExecutor(max_workers=4, thread_name_prefix="ai-outbox")
    return _executor


# --------------------------------------------------------------------------- #
# Mise en file
# --------------------------------------------------------------------------- #
def _enqueue(event_type: str, payload: dict, **links) -> OutboundEvent:
    event = OutboundEvent.objects.create(event_type=event_type, payload=payload, **links)
    if settings.AI_EVENTS_MODE == "sync":
        try:
            deliver(event.pk)
        except Exception:  # noqa: BLE001 — la livraison ne doit jamais casser l'opération métier
            logger.exception("Livraison synchrone de %s en échec", event.pk)
    else:
        transaction.on_commit(lambda: _get_executor().submit(_deliver_in_thread, event.pk))
    return event


def enqueue_cyber_analysis(security_event) -> OutboundEvent:
    return _enqueue(
        OutboundEventType.CYBER_ANALYSIS, payloads.build_cyber_payload(security_event), security_event=security_event
    )


def enqueue_action_result(action) -> OutboundEvent:
    return _enqueue(OutboundEventType.ACTION_RESULT, payloads.build_action_result_payload(action))


def enqueue_client_response(verification) -> OutboundEvent:
    return _enqueue(OutboundEventType.CLIENT_RESPONSE, payloads.build_client_response_payload(verification))


# --------------------------------------------------------------------------- #
# Livraison
# --------------------------------------------------------------------------- #
def _deliver_in_thread(event_id) -> None:
    try:
        deliver(event_id)
    except Exception:  # noqa: BLE001
        logger.exception("Livraison outbox %s en échec inattendu", event_id)
    finally:
        close_old_connections()


def _claim(event_id) -> OutboundEvent | None:
    now = timezone.now()
    with transaction.atomic():
        event = OutboundEvent.objects.select_for_update(skip_locked=True).filter(pk=event_id).first()
        if event is None or event.status != OutboundStatus.PENDING:
            return None
        if event.next_attempt_at and event.next_attempt_at > now:
            return None
        event.attempts += 1
        event.next_attempt_at = now + timedelta(seconds=LEASE_SECONDS)  # bail anti double-envoi
        event.save(update_fields=["attempts", "next_attempt_at"])
        return event


def deliver(event_id) -> bool:
    event = _claim(event_id)
    if event is None:
        return False
    client = get_ai_client()
    started = time.monotonic()
    try:
        if event.event_type == OutboundEventType.CYBER_ANALYSIS:
            result = client.analyze_cyber(event.payload)
            _handle_cyber_result(event, result, int((time.monotonic() - started) * 1000))
        elif event.event_type == OutboundEventType.ACTION_RESULT:
            client.send_action_result(event.payload)
        elif event.event_type == OutboundEventType.CLIENT_RESPONSE:
            client.send_client_response(event.payload)
    except AIUnavailableError as exc:
        _mark_failure(event, str(exc))
        return False

    OutboundEvent.objects.filter(pk=event.pk).update(status=OutboundStatus.SENT, sent_at=timezone.now(), last_error="")
    return True


def _mark_failure(event: OutboundEvent, error: str) -> None:
    exhausted = event.attempts >= settings.AI_OUTBOX_MAX_ATTEMPTS
    delay = min(5 * 2 ** max(event.attempts - 1, 0), 600)
    OutboundEvent.objects.filter(pk=event.pk).update(
        status=OutboundStatus.FAILED if exhausted else OutboundStatus.PENDING,
        last_error=error[:500],
        next_attempt_at=timezone.now() + timedelta(seconds=delay),
    )
    logger.warning("Événement %s (%s) non livré [%s/%s] : %s", event.pk, event.event_type, event.attempts,
                   settings.AI_OUTBOX_MAX_ATTEMPTS, error)
    if exhausted:
        from apps.notifications.services import notification_service

        notification_service.notify_admins(
            "Événement IA non livré",
            f"{event.event_type} {event.pk} abandonné après {event.attempts} tentatives : {error[:200]}",
            severity=RiskLevel.HIGH, related_type="OUTBOUND_EVENT", related_id=event.pk,
        )


def _handle_cyber_result(event: OutboundEvent, result, latency_ms: int) -> None:
    from apps.security.services import security_service

    AIAnalysis.objects.create(
        analysis_type=AnalysisType.CYBER, security_event_id=event.security_event_id,
        external_analysis_id=result.analysis_id, succeeded=True, risk_score=result.risk_score,
        risk_level=result.risk_level, request_payload=event.payload, response_payload=result.raw, latency_ms=latency_ms,
    )
    if event.security_event_id and RISK_ORDER[result.risk_level] >= RISK_ORDER[RiskLevel.HIGH]:
        security_event = event.security_event
        security_service.open_incident(
            incident_type=IncidentType.CYBER, risk_level=result.risk_level, origin=Origin.AI,
            title=f"{result.threat_type or 'Menace'} — {security_event.event_type} depuis {security_event.source_ip}",
            description=f"Analyse IA {result.analysis_id}, score {result.risk_score}",
            customer=getattr(security_event.user, "customer", None) if security_event.user_id else None,
            security_event=security_event, ai_analysis_id=result.analysis_id,
        )


def flush_pending(limit: int = 100) -> dict:
    now = timezone.now()
    ids = list(
        OutboundEvent.objects.filter(status=OutboundStatus.PENDING)
        .filter(next_attempt_at__isnull=True)
        .values_list("pk", flat=True)[:limit]
    ) + list(
        OutboundEvent.objects.filter(status=OutboundStatus.PENDING, next_attempt_at__lte=now)
        .values_list("pk", flat=True)[:limit]
    )
    sent = sum(1 for event_id in ids if deliver(event_id))
    return {"processed": len(ids), "sent": sent}
