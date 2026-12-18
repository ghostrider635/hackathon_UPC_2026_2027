"""
Jeu de données de démonstration (idempotent).

    python manage.py seed_demo
    python manage.py seed_demo --password "MotDePasseDemo!2026"
"""
import os
from decimal import Decimal

from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand
from django.db import transaction

from apps.accounts.models import Account, Customer
from apps.core.enums import AccountStatus

DEMO_CLIENTS = [
    # username, ref, nom, comptes [(numéro, libellé, solde, statut)]
    ("alice", "CUS-0001", "Alice Mbuyi", [("CD0001000000000001", "Compte courant", "25000.00", AccountStatus.ACTIVE),
                                          ("CD0001000000000002", "Épargne", "80000.00", AccountStatus.ACTIVE)]),
    ("bob", "CUS-0002", "Bob Kalala", [("CD0002000000000001", "Compte courant", "1500.00", AccountStatus.ACTIVE)]),
    ("carine", "CUS-0003", "Carine Ilunga", [("CD0003000000000001", "Compte courant", "5000.00", AccountStatus.RESTRICTED)]),
    ("david", "CUS-0004", "David Tshibanda", [("CD0004000000000001", "Compte courant", "300.00", AccountStatus.BLOCKED)]),
]


OPERATOR_PERMISSIONS = [
    "approve_transaction", "retry_transaction_analysis", "change_account_status",
    "revoke_bank_session", "manage_incident", "flush_outbox",
]


class Command(BaseCommand):
    help = "Crée un administrateur et des clients/comptes de démonstration."

    def add_arguments(self, parser):
        parser.add_argument("--password", default=os.environ.get("DEMO_PASSWORD", "SyAnBank!2026"))
        parser.add_argument("--admin-password", default=os.environ.get("DEMO_ADMIN_PASSWORD", "AdminSyAnBank!2026"))

    @transaction.atomic
    def handle(self, *args, **options):
        User = get_user_model()

        admin, created = User.objects.get_or_create(username="admin", defaults={"is_staff": True, "is_superuser": True})
        if created:
            admin.set_password(options["admin_password"])
            admin.save()

        # OWASP API5 — rôles back-office séparés : opérateur (écriture) / analyste (lecture seule)
        from django.contrib.auth.models import Group, Permission

        operators, _ = Group.objects.get_or_create(name="Opérateurs risque")
        operators.permissions.set(Permission.objects.filter(codename__in=OPERATOR_PERMISSIONS))
        for username, group in (("operateur", operators), ("analyste", None)):
            staff, created = User.objects.get_or_create(username=username, defaults={"is_staff": True})
            if created:
                staff.set_password(options["admin_password"])
                staff.save()
            if group:
                staff.groups.add(group)

        for username, ref, name, accounts in DEMO_CLIENTS:
            user, created = User.objects.get_or_create(username=username, defaults={"first_name": name.split()[0]})
            if created:
                user.set_password(options["password"])
                user.save()
            customer, _ = Customer.objects.get_or_create(user=user, defaults={"customer_ref": ref, "full_name": name})
            for number, label, balance, status in accounts:
                Account.objects.get_or_create(
                    account_number=number,
                    defaults={
                        "customer": customer, "label": label, "currency": settings.DEFAULT_CURRENCY,
                        "balance": Decimal(balance), "status": status,
                        "daily_transfer_limit": settings.DEFAULT_DAILY_TRANSFER_LIMIT,
                    },
                )

        self.stdout.write(self.style.SUCCESS("Données de démonstration prêtes."))
        self.stdout.write(f"  admin / {options['admin_password']}  (superadmin, back-office complet)")
        self.stdout.write(f"  operateur / {options['admin_password']}  (back-office : lecture + actions)")
        self.stdout.write(f"  analyste / {options['admin_password']}  (back-office : lecture seule)")
        for username, ref, _, accounts in DEMO_CLIENTS:
            nums = ", ".join(f"{a[0]} [{a[3]}]" for a in accounts)
            self.stdout.write(f"  {username} / {options['password']}  {ref} -> {nums}")
