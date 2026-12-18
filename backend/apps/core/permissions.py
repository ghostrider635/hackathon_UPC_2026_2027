from rest_framework.permissions import BasePermission


class IsService(BasePermission):
    message = "Réservé aux services authentifiés"

    def has_permission(self, request, view) -> bool:
        return bool(getattr(request.user, "is_service", False))


class IsBankClient(BasePermission):
    message = "Réservé aux clients de la banque"

    def has_permission(self, request, view) -> bool:
        user = request.user
        return bool(
            user
            and user.is_authenticated
            and not getattr(user, "is_service", False)
            and hasattr(user, "customer")
        )


class IsBankAdmin(BasePermission):
    """Lecture back-office : tout membre du staff."""

    message = "Réservé aux administrateurs"

    def has_permission(self, request, view) -> bool:
        user = request.user
        return bool(user and user.is_authenticated and not getattr(user, "is_service", False) and user.is_staff)


def HasBankPermission(perm: str):
    """
    OWASP API5:2023 — Broken Function Level Authorization.
    Les fonctions d'ÉCRITURE du back-office exigent une permission Django explicite
    (ex. `transactions.approve_transaction`), pas seulement `is_staff` :
    un analyste en lecture seule ne peut ni approuver, ni bloquer, ni révoquer.
    """

    class _HasBankPermission(BasePermission):
        message = f"Permission requise : {perm}"

        def has_permission(self, request, view) -> bool:
            user = request.user
            return bool(
                user and user.is_authenticated and not getattr(user, "is_service", False)
                and user.is_staff and user.has_perm(perm)
            )

    _HasBankPermission.__name__ = f"HasBankPermission[{perm}]"
    return _HasBankPermission
