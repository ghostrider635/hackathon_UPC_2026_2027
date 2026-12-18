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
    message = "Réservé aux administrateurs"

    def has_permission(self, request, view) -> bool:
        user = request.user
        return bool(user and user.is_authenticated and not getattr(user, "is_service", False) and user.is_staff)
