from django.core.management.base import BaseCommand

from apps.transactions.services import transaction_service


class Command(BaseCommand):
    help = "Relance l'analyse IA des transactions restées en PENDING_ANALYSIS (IA indisponible)."

    def add_arguments(self, parser):
        parser.add_argument("--limit", type=int, default=50)

    def handle(self, *args, **options):
        result = transaction_service.retry_pending_analyses(limit=options["limit"])
        self.stdout.write(self.style.SUCCESS(f"Analyses : {result['resolved']}/{result['processed']} résolue(s)"))
