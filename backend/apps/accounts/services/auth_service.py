"""
Authentification client/admin avec protections locales (OWASP A07) :

* verrouillage par identifiant (cache) pour TOUS les comptes, y compris inexistants
  et administrateurs → même réponse (423) : pas d'énumération de comptes ;
* verrouillage persistant (base) des clients + notifications ;
* limitation des échecs par IP (credential stuffing) ;
* mot de passe jamais journalisé (sensitive_variables, redaction, payloads minimisés).
"""
from __future__ import annotations

from datetime import timedelta

from django.conf import settings
from django.contrib.auth import authenticate, get_user_model
from django.db import transaction
from django.db.models import F
from django.utils import timezone
from django.views.decorators.debug import sensitive_variables

from apps.accounts.models import BankSession, Customer
from apps.accounts.services import session_service
from apps.audit.services import audit_service
from apps.core.actors import Actor
from apps.core.enums import RiskLevel, SecurityEventType
from apps.core.exceptions import AccountLockedError, AuthenticationError


@sensitive_variables("password")
def login(*, username: str, password: str, ip: str, user_agent: str = "", device_id: str = "") -> tuple[str, BankSession]:
    from apps.notifications.services import notification_service
    from apps.security.services import security_service

    User = get_user_model()
    user = User.objects.filter(username=username).first()
    customer: Customer | None = getattr(user, "customer", None) if user else None
    now = timezone.now()

    try:
        security_service.check_login_allowed(username, ip)
        if customer and customer.is_locked(now):
            raise AccountLockedError()
    except AccountLockedError:
        security_service.record_event_throttled(
            f"locked:{username.lower()}:{ip}", SecurityEventType.LOGIN_WHILE_LOCKED, RiskLevel.HIGH, ip=ip, user=user,
            path="/api/auth/login", details={"known_user": user is not None},
        )
        raise

    authenticated = authenticate(username=username, password=password)
    if authenticated is None or not authenticated.is_active:
        failures = security_service.register_login_failure(username, ip)
        locked = failures >= settings.LOGIN_MAX_ATTEMPTS
        if customer:
            with transaction.atomic():
                Customer.objects.filter(pk=customer.pk).update(failed_login_count=F("failed_login_count") + 1)
                customer.refresh_from_db(fields=["failed_login_count"])
                if customer.failed_login_count >= settings.LOGIN_MAX_ATTEMPTS:
                    customer.locked_until = now + timedelta(minutes=settings.LOGIN_LOCK_MINUTES)
                    customer.save(update_fields=["locked_until"])
                    locked = True
            failures = max(failures, customer.failed_login_count)

        security_service.record_event(
            SecurityEventType.LOGIN_FAILED, RiskLevel.HIGH if failures >= 3 else RiskLevel.MEDIUM,
            ip=ip, user=user, path="/api/auth/login",
            details={"known_user": user is not None, "failed_count": failures, "device_id": device_id[:128]},
        )
        audit_service.record(
            "LOGIN_FAILED", actor=Actor("ANONYMOUS", "-", ip), target_type="USER",
            target_id=user.pk if user else "", details={"failed_count": failures},
        )
        if locked:
            security_service.record_event(
                SecurityEventType.ACCOUNT_LOCKED, RiskLevel.HIGH, ip=ip, user=user, path="/api/auth/login",
                details={"customer_id": str(customer.pk) if customer else None, "failed_count": failures,
                         "privileged": bool(user and user.is_staff)},
            )
            if customer:
                notification_service.notify_client(
                    customer, "Accès verrouillé",
                    "Plusieurs tentatives de connexion ont échoué. L'accès est temporairement verrouillé.",
                    severity=RiskLevel.HIGH,
                )
            if user is not None:
                notification_service.notify_admins(
                    "Verrouillage de compte",
                    f"Compte {customer.customer_ref if customer else user.username} verrouillé après "
                    f"{failures} échecs depuis {ip}.",
                    severity=RiskLevel.CRITICAL if user.is_staff else RiskLevel.HIGH,
                    related_type="CUSTOMER" if customer else "USER", related_id=customer.pk if customer else user.pk,
                )
            raise AccountLockedError()
        raise AuthenticationError("Identifiants invalides")

    security_service.clear_login_failures(username)
    if customer and (customer.failed_login_count or customer.locked_until):
        Customer.objects.filter(pk=customer.pk).update(failed_login_count=0, locked_until=None)

    raw_token, session = session_service.create_session(authenticated, ip=ip, user_agent=user_agent, device_id=device_id)
    security_service.record_event(
        SecurityEventType.LOGIN_SUCCESS, RiskLevel.LOW, ip=ip, user=authenticated, session=session,
        details={"device_id": device_id[:128], "privileged": authenticated.is_staff},
    )
    audit_service.record(
        "LOGIN_SUCCESS", actor=Actor.from_user(authenticated, ip), target_type="SESSION", target_id=session.pk
    )
    return raw_token, session


def logout(session: BankSession, actor: Actor) -> None:
    session_service.revoke_session(session.pk, reason="Déconnexion", actor=actor)
