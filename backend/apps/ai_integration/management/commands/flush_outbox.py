from django.core.management.base import BaseCommand

from apps.ai_integration.services import event_dispatcher


class Command(BaseCommand):
    help = "Rejoue les événements sortants (outbox) non livrés au moteur IA."

    def add_arguments(self, parser):
        parser.add_argument("--limit", type=int, default=100)

    def handle(self, *args, **options):
        result = event_dispatcher.flush_pending(limit=options["limit"])
        self.stdout.write(self.style.SUCCESS(f"Outbox : {result['sent']}/{result['processed']} événement(s) livré(s)"))
