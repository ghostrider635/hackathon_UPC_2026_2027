from django.db import migrations

from apps.core.db_triggers import append_only_backward, append_only_forward


class Migration(migrations.Migration):
    dependencies = [("transactions", "0001_initial")]

    operations = [
        migrations.RunPython(append_only_forward("ledger_entries"), append_only_backward("ledger_entries")),
    ]
