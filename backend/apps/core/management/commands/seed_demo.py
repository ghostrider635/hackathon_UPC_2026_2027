"""
Jeu de données de démonstration (idempotent).

    python manage.py seed_demo
    python manage.py seed_demo --password "MotDePasseDemo!2026"

Personas alignés sur le frontend RawSecure (Grâce Mbuyi, Jonathan Mukendi…), numéros de compte au
format attendu par le frontend (RS-CD-XXXX-XXXXXX-USD|CDF), commerçants des paiements courants.
Aucun historique de transaction n'est fabriqué : l'activité est produite par l'application réelle
(ou par les scénarios /api/demo/* qui passent par les vrais services).
"""
import os
from datetime import timedelta
from decimal import Decimal

from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand
from django.db import transaction
from django.utils import timezone

from apps.accounts.models import Account, Beneficiary, Customer, Merchant
from apps.core.enums import AccountStatus

A, R, B = AccountStatus.ACTIVE, AccountStatus.RESTRICTED, AccountStatus.BLOCKED

DEMO_CLIENTS = [
    # username, référence, nom, ville, [(devise, solde, statut)]
    ("gmbuyi", "CUS-GMBUYI", "Grâce Mbuyi", "Kinshasa", [("USD", "15000.00", A), ("CDF", "4250000.00", A)]),
    ("pkabongo", "CUS-PKABONGO", "Patrick Kabongo", "Lubumbashi", [("USD", "8200.00", A)]),
    ("jmukendi", "CUS-JMUKENDI", "Jonathan Mukendi", "Kinshasa", [("USD", "3450.00", A)]),
    ("ekasongo", "CUS-EKASONGO", "Esther Kasongo", "Goma", [("USD", "2180.00", A), ("CDF", "1800000.00", A)]),
    ("nmbala", "CUS-NMBALA", "Nadège Mbala", "Kinshasa", [("USD", "12300.00", A)]),
    ("dngalula", "CUS-DNGALULA", "Divine Ngalula", "Kolwezi", [("USD", "21050.00", A)]),
    ("fmwamba", "CUS-FMWAMBA", "Fiston Mwamba", "Kisangani", [("USD", "940.00", R)]),
    ("rnsimba", "CUS-RNSIMBA", "Ruth Nsimba", "Matadi", [("USD", "5720.00", B)]),
]

#: (client, cible, alias, ancienneté en jours) — bénéficiaires « connus » de Grâce Mbuyi
DEMO_BENEFICIARIES = [
    ("gmbuyi", "jmukendi", "Jonathan", 120),
    ("gmbuyi", "pkabongo", "Patrick", 45),
    ("pkabongo", "gmbuyi", "Grâce", 60),
]

#: Commerçants proposés par le formulaire de paiement du frontend (libellés identiques)
DEMO_MERCHANTS = [
    ("SNEL", "SNEL – facture électricité", "Kinshasa"),
    ("REGIDESO", "REGIDESO – facture eau", "Kinshasa"),
    ("KINPLAZA", "Supermarché Kin Plaza", "Kinshasa"),
    ("UNIKIN", "Université de Kinshasa – frais académiques", "Kinshasa"),
    ("PHARMABLVD", "Pharmacie du Boulevard", "Kinshasa"),
]

OPERATOR_PERMISSIONS = [
    "approve_transaction", "retry_transaction_analysis", "change_account_status",
    "revoke_bank_session", "manage_incident", "flush_outbox",
]


def _account_number(index: int, sub: int, currency: str) -> str:
    return f"RS-CD-{1000 + index:04d}-{523400 + index * 131 + sub * 7:06d}-{currency}"


def _daily_limit(currency: str) -> Decimal:
    base = Decimal(settings.DEFAULT_DAILY_TRANSFER_LIMIT)
    return base * Decimal(settings.FX_CDF_PER_USD) if currency == "CDF" else base


class Command(BaseCommand):
    help = "Crée les administrateurs, clients, comptes, bénéficiaires et commerçants de démonstration."

    def add_arguments(self, parser):
        parser.add_argument("--password", default=os.environ.get("DEMO_PASSWORD", "RawSecure#2026"))
        parser.add_argument("--admin-password", default=os.environ.get("DEMO_ADMIN_PASSWORD", "Admin#2026"))

    @transaction.atomic
    def handle(self, *args, **options):
        User = get_user_model()

        admin, created = User.objects.get_or_create(
            username="admin",
            defaults={"is_staff": True, "is_superuser": True, "first_name": "Christelle", "last_name": "Ilunga",
                      "email": "admin@rawsecure.demo"},
        )
        if created:
            admin.set_password(options["admin_password"])
            admin.save()

        # OWASP API5 — rôles back-office séparés : opérateur (écriture) / analyste (lecture seule)
        from django.contrib.auth.models import Group, Permission

        operators, _ = Group.objects.get_or_create(name="Opérateurs risque")
        operators.permissions.set(Permission.objects.filter(codename__in=OPERATOR_PERMISSIONS))
        for username, group in (("operateur", operators), ("analyste", None)):
            staff, created = User.objects.get_or_create(
                username=username, defaults={"is_staff": True, "email": f"{username}@rawsecure.demo"}
            )
            if created:
                staff.set_password(options["admin_password"])
                staff.save()
            if group:
                staff.groups.add(group)

        for index, (username, ref, name, city, accounts) in enumerate(DEMO_CLIENTS):
            user, created = User.objects.get_or_create(
                username=username, defaults={"first_name": name.split()[0], "email": f"{username}@mail.demo"}
            )
            if created:
                user.set_password(options["password"])
                user.save()
            customer, _ = Customer.objects.get_or_create(
                user=user, defaults={"customer_ref": ref, "full_name": name, "country": "RD Congo", "city": city}
            )
            for sub, (currency, balance, status) in enumerate(accounts):
                Account.objects.get_or_create(
                    account_number=_account_number(index, sub, currency),
                    defaults={
                        "customer": customer, "label": "Compte courant" if currency == "USD" else "Compte en francs",
                        "currency": currency, "balance": Decimal(balance), "status": status,
                        "daily_transfer_limit": _daily_limit(currency),
                    },
                )

        for index, (code, name, city) in enumerate(DEMO_MERCHANTS, start=len(DEMO_CLIENTS) + 10):
            user, created = User.objects.get_or_create(username=f"merchant-{code.lower()}", defaults={"is_active": False})
            if created:
                user.set_unusable_password()  # compte technique : aucune connexion possible
                user.save()
            customer, _ = Customer.objects.get_or_create(
                user=user, defaults={"customer_ref": f"MER-{code}", "full_name": name, "country": "RD Congo",
                                     "city": city},
            )
            account, _ = Account.objects.get_or_create(
                account_number=_account_number(index, 0, "USD"),
                defaults={"customer": customer, "label": "Encaissements", "currency": "USD",
                          "balance": Decimal("0.00"), "daily_transfer_limit": Decimal("0.00")},
            )
            Merchant.objects.get_or_create(code=code, defaults={"name": name, "account": account})

        now = timezone.now()
        for owner, target, alias, days in DEMO_BENEFICIARIES:
            customer = Customer.objects.get(user__username=owner)
            account = Account.objects.filter(customer__user__username=target, currency="USD").first()
            beneficiary, created = Beneficiary.objects.get_or_create(
                customer=customer, account=account, defaults={"alias": alias}
            )
            if created:  # ancienneté réelle d'un bénéficiaire « connu »
                Beneficiary.objects.filter(pk=beneficiary.pk).update(created_at=now - timedelta(days=days))

        self.stdout.write(self.style.SUCCESS("Données de démonstration prêtes."))
        self.stdout.write(f"  admin / {options['admin_password']}  (super-administrateur, back-office complet)")
        self.stdout.write(f"  operateur / {options['admin_password']}  (back-office : lecture + interventions)")
        self.stdout.write(f"  analyste / {options['admin_password']}  (back-office : lecture seule)")
        for index, (username, ref, name, _, accounts) in enumerate(DEMO_CLIENTS):
            nums = ", ".join(f"{_account_number(index, sub, a[0])} [{a[2]}]" for sub, a in enumerate(accounts))
            self.stdout.write(f"  {username} / {options['password']}  {name} -> {nums}")
