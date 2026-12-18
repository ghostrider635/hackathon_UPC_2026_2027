"""Représentation de l'auteur d'une opération (pour l'audit et les décisions)."""
from __future__ import annotations

from dataclasses import dataclass

from .enums import ActorType


@dataclass(frozen=True)
class Actor:
    type: str
    id: str
    ip: str | None = None

    @classmethod
    def system(cls, name: str = "syanbank") -> "Actor":
        return cls(ActorType.SYSTEM, name)

    @classmethod
    def ai(cls, name: str = "ai-engine") -> "Actor":
        return cls(ActorType.AI_AGENT, name)

    @classmethod
    def from_user(cls, user, ip: str | None = None) -> "Actor":
        actor_type = ActorType.ADMIN if getattr(user, "is_staff", False) else ActorType.CLIENT
        return cls(actor_type, str(user.pk), ip)
