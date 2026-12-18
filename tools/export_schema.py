#!/usr/bin/env python
"""
Exporte le DDL SQL des modules SyAnBank à partir des migrations Django,
SANS serveur de base de données (utile pour relire / partager le schéma).

    python tools/export_schema.py                    # PostgreSQL -> database/schema.sql
    python tools/export_schema.py --vendor mysql -o database/schema.mysql.sql

La source de vérité reste les migrations : en déploiement, utiliser `manage.py migrate`.
"""
from __future__ import annotations

import argparse
import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "backend"))

OUR_APPS = ["accounts", "audit", "notifications", "security", "ai_integration", "transactions", "actions"]
TRIGGER_TABLES = {("audit", "0002_append_only_triggers"): "audit_logs",
                  ("transactions", "0002_append_only_triggers"): "ledger_entries"}


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--vendor", choices=["postgresql", "mysql"], default="postgresql")
    parser.add_argument("-o", "--output", default=None)
    args = parser.parse_args()

    os.environ.update({"DJANGO_SETTINGS_MODULE": "config.settings", "DB_ENGINE": args.vendor, "DJANGO_DEBUG": "true"})
    import django

    django.setup()
    from django.db import connection
    from django.db.migrations.loader import MigrationLoader
    from django.db.migrations.state import ProjectState

    from apps.core.db_triggers import append_only_forward

    # Évite toute connexion : version serveur supposée.
    if args.vendor == "postgresql":
        connection.__dict__["pg_version"] = 160000
        # Les AddField avec valeur par défaut passent des paramètres : psycopg
        # les compose via un curseur (donc une connexion). On les cite hors ligne.
        from psycopg import sql as pg_sql

        connection.ops.compose_sql = lambda query, params: (
            query % tuple(pg_sql.quote(p) for p in params) if params else query
        )
    else:
        connection.__dict__["mysql_server_data"] = {
            "version": "8.0.36", "sql_mode": "STRICT_TRANS_TABLES", "default_storage_engine": "InnoDB",
            "sql_auto_is_null": False, "lower_case_table_names": 0, "has_zoneinfo_database": True,
        }
        connection.__dict__["mysql_server_info"] = "8.0.36"
        connection.__dict__["mysql_version"] = (8, 0, 36)
        connection.__dict__["mysql_is_mariadb"] = False

    loader = MigrationLoader(None, ignore_no_migrations=True)
    plan: list[tuple[str, str]] = []
    for leaf in sorted(loader.graph.leaf_nodes()):
        for node in loader.graph.forwards_plan(leaf):
            if node not in plan:
                plan.append(node)

    state = ProjectState(real_apps=loader.unmigrated_apps)
    chunks: list[str] = []
    for node in plan:
        migration = loader.graph.nodes[node]
        if node[0] not in OUR_APPS:
            state = migration.mutate_state(state, preserve=False)
            continue
        with connection.schema_editor(collect_sql=True, atomic=False) as editor:
            state = migration.apply(state, editor, collect_sql=True)
            if node in TRIGGER_TABLES:
                editor.collected_sql = []
                append_only_forward(TRIGGER_TABLES[node])(None, editor)
            sql = [line for line in editor.collected_sql if not line.startswith("-- MIGRATION NOW")]
        chunks.append(f"\n-- ---------------------------------------------------------------- {node[0]}.{node[1]}\n" + "\n".join(sql))

    header = (
        "-- ============================================================================\n"
        f"-- SyAnBank — schéma {args.vendor} (GÉNÉRÉ depuis les migrations Django)\n"
        "-- Source de vérité : backend/apps/*/migrations — régénérer : python tools/export_schema.py\n"
        "-- Les tables auth_* / django_* (utilisateurs, permissions) sont créées par `manage.py migrate`.\n"
        "-- Montants : NUMERIC(18,2). Tables append-only : audit_logs, ledger_entries (triggers).\n"
        "-- ============================================================================\n"
    )
    output = Path(args.output) if args.output else ROOT / "database" / ("schema.sql" if args.vendor == "postgresql" else "schema.mysql.sql")
    output.write_text(header + "\n".join(chunks) + "\n", encoding="utf-8")
    print(f"Schéma écrit dans {output}")


if __name__ == "__main__":
    main()
