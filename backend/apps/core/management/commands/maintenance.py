"""
Boucle de maintenance (à lancer à côté du serveur pendant la démo) :
retry des analyses IA en attente, rejeu de l'outbox, expiration des vérifications.

    python manage.py maintenance            # une passe
    python manage.py maintenance --loop 15  # toutes les 15 s
"""
import time

from django.core.management.base import BaseCommand
from django.db import close_old_connections

from apps.ai_integration.services import event_dispatcher
from apps.security.services import verification_service
from apps.transactions.services import integrity_service, transaction_service


class Command(BaseCommand):
    help = "Retry analyses IA + outbox + expiration des vérifications."

    def add_arguments(self, parser):
        parser.add_argument("--loop", type=int, default=0, help="Intervalle en secondes (0 = une seule passe)")

    def handle(self, *args, **options):
        while True:
            expired = verification_service.expire_overdue()
            analyses = transaction_service.retry_pending_analyses()
            outbox = event_dispatcher.flush_pending()
            integrity = integrity_service.run_full_check(alert=True)  # OWASP A08
            self.stdout.write(
                f"[maintenance] vérifications expirées={expired} analyses={analyses} outbox={outbox} "
                f"intégrité={'OK' if integrity['valid'] else 'VIOLATION'}"
            )
            if not options["loop"]:
                break
            close_old_connections()
            time.sleep(options["loop"])
