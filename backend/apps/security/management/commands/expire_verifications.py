from django.core.management.base import BaseCommand

from apps.security.services import verification_service


class Command(BaseCommand):
    help = "Passe en EXPIRED les vérifications client échues (transactions associées rejetées)."

    def handle(self, *args, **options):
        count = verification_service.expire_overdue()
        self.stdout.write(self.style.SUCCESS(f"{count} vérification(s) expirée(s)"))
