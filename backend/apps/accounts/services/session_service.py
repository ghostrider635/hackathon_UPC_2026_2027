"""
Sessions bancaires (OWASP A07) :

* jeton aléatoire 256 bits, seul son SHA-256 est stocké ;
* expiration glissante (clients SESSION_TTL_MINUTES, admins ADMIN_SESSION_TTL_MINUTES)
  + durée de vie ABSOLUE (SESSION_ABSOLUTE_TTL_HOURS) ;
* nombre de sessions actives borné (les plus anciennes sont révoquées) ;
* changement d'IP/appareil : événement SESSION_ANOMALY envoyé à l'IA ; pour un
  administrateur, la session est révoquée (Zero Trust, ADMIN_SESSION_IP_BINDING).
"""
from __future__ import annotations

import secrets
from datetime import timedelta

from django.conf import settings
from django.db import transaction
from django.utils import timezone

from apps.accounts.models import BankSession
from apps.audit.services import audit_service
from apps.core.actors import Actor
from apps.core.enums import RiskLevel, SecurityEventType, SessionStatus
from apps.core.exceptions import NotFoundError
from apps.core.utils import sha256_hex

SLIDING_REFRESH_SECONDS = 60


def hash_token(raw_token: str) -> str:
    return sha256_hex(raw_token)


def _ttl(user) -> timedelta:
    minutes = settings.ADMIN_SESSION_TTL_MINUTES if user.is_staff else settings.SESSION_TTL_MINUTES
    return timedelta(minutes=minutes)


def _absolute_deadline(session: BankSession):
    return session.created_at + timedelta(hours=settings.SESSION_ABSOLUTE_TTL_HOURS)


def create_session(user, *, ip: str | None, user_agent: str = "", device_id: str = "") -> tuple[str, BankSession]:
    raw_token = secrets.token_urlsafe(32)
    now = timezone.now()
    with transaction.atomic():
        session = BankSession.objects.create(
            user=user,
            token_hash=hash_token(raw_token),
            ip_address=ip,
            user_agent=(user_agent or "")[:255],
            device_id=(device_id or "")[:128],
            last_seen_at=now,
            expires_at=now + _ttl(user),
        )
        # Ordre chronologique strict par utilisateur (horloge à faible résolution => égalités)
        latest = (BankSession.objects.filter(user=user).exclude(pk=session.pk)
                  .order_by("-created_at").values_list("created_at", flat=True).first())
        if latest and latest >= session.created_at:
            session.created_at = latest + timedelta(microseconds=1)
            BankSession.objects.filter(pk=session.pk).update(created_at=session.created_at)
        _enforce_session_cap(user, keep=session.pk)
    return raw_token, session


def _enforce_session_cap(user, *, keep) -> None:
    """Garde la session qui vient d'être ouverte + les plus récentes ; révoque le surplus.
    (`keep` explicite : deux connexions dans la même milliseconde ont le même created_at.)"""
    others = list(
        BankSession.objects.filter(user=user, status=SessionStatus.ACTIVE).exclude(pk=keep)
        .order_by("-created_at", "-last_seen_at").values_list("pk", flat=True)
    )
    overflow = others[max(settings.MAX_ACTIVE_SESSIONS - 1, 0):]
    if overflow:
        BankSession.objects.filter(pk__in=overflow).update(
            status=SessionStatus.REVOKED, revoked_at=timezone.now(), revoked_reason="MAX_ACTIVE_SESSIONS"
        )


def resolve_session(raw_token: str, *, ip: str | None = None, user_agent: str = "") -> BankSession | None:
    session = BankSession.objects.select_related("user").filter(token_hash=hash_token(raw_token)).first()
    if session is None or session.status != SessionStatus.ACTIVE:
        return None
    now = timezone.now()
    if session.expires_at <= now or _absolute_deadline(session) <= now:
        BankSession.objects.filter(pk=session.pk, status=SessionStatus.ACTIVE).update(status=SessionStatus.EXPIRED)
        return None

    if ip and session.ip_address and ip != session.ip_address:
        if not _handle_ip_change(session, ip, user_agent):
            return None

    if (now - session.last_seen_at).total_seconds() > SLIDING_REFRESH_SECONDS:
        session.last_seen_at = now
        session.expires_at = min(now + _ttl(session.user), _absolute_deadline(session))
        BankSession.objects.filter(pk=session.pk).update(last_seen_at=now, expires_at=session.expires_at)
    return session


def _handle_ip_change(session: BankSession, ip: str, user_agent: str) -> bool:
    """Retourne False si la session doit être refusée."""
    from apps.security.services import security_service

    privileged = session.user.is_staff
    security_service.record_event_throttled(
        f"session-ip:{session.pk}:{ip}", SecurityEventType.SESSION_ANOMALY,
        RiskLevel.HIGH if privileged else RiskLevel.MEDIUM,
        ip=ip, user=session.user, session=session,
        details={"anomaly": "IP_CHANGED", "initial_ip": session.ip_address,
                 "user_agent_changed": bool(user_agent) and user_agent[:255] != session.user_agent,
                 "privileged": privileged},
        window_seconds=3600,
    )
    if privileged and settings.ADMIN_SESSION_IP_BINDING:
        revoke_session(session.pk, reason="ADMIN_SESSION_IP_CHANGED", actor=Actor.system())
        return False
    return True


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
