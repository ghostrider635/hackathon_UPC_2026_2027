"""
Notifications in-app (clients et administrateurs).
Point d'extension : brancher SMS / e-mail / push ici sans toucher aux autres modules.
"""
from __future__ import annotations

import logging

from apps.core.enums import NotificationRecipient, RiskLevel
from apps.notifications.models import Notification

logger = logging.getLogger(__name__)


def notify_client(customer, title: str, message: str, *, severity: str = RiskLevel.LOW,
                  related_type: str = "", related_id="") -> Notification:
    return Notification.objects.create(
        recipient_type=NotificationRecipient.CLIENT, customer=customer, title=title[:150], message=message[:1000],
        severity=severity, related_type=related_type, related_id=str(related_id or ""),
    )


def notify_admins(title: str, message: str, *, severity: str = RiskLevel.MEDIUM,
                  related_type: str = "", related_id="") -> Notification:
    logger.warning("[ADMIN] %s — %s", title, message)
    return Notification.objects.create(
        recipient_type=NotificationRecipient.ADMIN, title=title[:150], message=message[:1000],
        severity=severity, related_type=related_type, related_id=str(related_id or ""),
    )
