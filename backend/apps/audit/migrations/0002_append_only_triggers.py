from django.db import migrations

from apps.core.db_triggers import append_only_backward, append_only_forward


class Migration(migrations.Migration):
    dependencies = [("audit", "0001_initial")]

    operations = [
        migrations.RunPython(append_only_forward("audit_logs"), append_only_backward("audit_logs")),
    ]
