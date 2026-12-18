from __future__ import annotations

import secrets
from datetime import timedelta

from django.conf import settings
from django.db import transaction
from django.utils import timezone

from apps.accounts.models import BankSession
from apps.audit.services import audit_service
from apps.core.actors import Actor
from apps.core.enums import SessionStatus
from apps.core.exceptions import NotFoundError
from apps.core.utils import sha256_hex

SLIDING_REFRESH_SECONDS = 60


def hash_token(raw_token: str) -> str:
    return sha256_hex(raw_token)


def create_session(user, *, ip: str | None, user_agent: str = "", device_id: str = "") -> tuple[str, BankSession]:
    raw_token = secrets.token_urlsafe(32)
    now = timezone.now()
    session = BankSession.objects.create(
        user=user,
        token_hash=hash_token(raw_token),
        ip_address=ip,
        user_agent=(user_agent or "")[:255],
        device_id=(device_id or "")[:128],
        last_seen_at=now,
        expires_at=now + timedelta(minutes=settings.SESSION_TTL_MINUTES),
    )
    return raw_token, session


def resolve_session(raw_token: str) -> BankSession | None:
    session = BankSession.objects.select_related("user").filter(token_hash=hash_token(raw_token)).first()
    if session is None or session.status != SessionStatus.ACTIVE:
        return None
    now = timezone.now()
    if session.expires_at <= now:
        BankSession.objects.filter(pk=session.pk, status=SessionStatus.ACTIVE).update(status=SessionStatus.EXPIRED)
        return None
    if (now - session.last_seen_at).total_seconds() > SLIDING_REFRESH_SECONDS:
        session.last_seen_at = now
        session.expires_at = now + timedelta(minutes=settings.SESSION_TTL_MINUTES)
        BankSession.objects.filter(pk=session.pk).update(last_seen_at=now, expires_at=session.expires_at)
    return session


def revoke_session(session_id, *, reason: str, actor: Actor) -> BankSession:
    with transaction.atomic():
        session = BankSession.objects.select_for_update().filter(pk=session_id).first()
        if session is None:
            raise NotFoundError("Session introuvable")
        if session.status == SessionStatus.ACTIVE:
            session.status = SessionStatus.REVOKED
            session.revoked_at = timezone.now()
            session.revoked_reason = reason[:255]
            session.save(update_fields=["status", "revoked_at", "revoked_reason"])
            audit_service.record(
                "SESSION_REVOKED", actor=actor, target_type="SESSION", target_id=session.pk, details={"reason": reason}
            )
    return session


def revoke_all_sessions(user, *, reason: str, actor: Actor) -> int:
    with transaction.atomic():
        count = BankSession.objects.filter(user=user, status=SessionStatus.ACTIVE).update(
            status=SessionStatus.REVOKED, revoked_at=timezone.now(), revoked_reason=reason[:255]
        )
        audit_service.record(
            "ALL_SESSIONS_REVOKED", actor=actor, target_type="USER", target_id=user.pk,
            details={"reason": reason, "revoked_count": count},
        )
    return count
