#!/usr/bin/env python
"""
OWASP API9 (Improper Inventory Management) — inventaire généré de toutes les routes exposées.

    python tools/api_inventory.py            # régénère docs/API_INVENTORY.md
    python tools/api_inventory.py --check    # échoue si le fichier versionné n'est plus à jour

Pour chaque route : méthodes, authentification, permissions et limites de débit, lues
directement sur les vues DRF. Le test `test_owasp_api_2023.py` vérifie l'absence de dérive :
toute nouvelle route doit apparaître dans l'inventaire versionné (aucune API « fantôme »).
"""
from __future__ import annotations

import argparse
import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUTPUT = ROOT / "docs" / "API_INVENTORY.md"
EXCLUDED_PREFIXES = ("django-admin/",)  # admin Django : surface séparée, désactivée par défaut en prod
HTTP_METHODS = ("get", "post", "put", "patch", "delete")


def _names(items) -> str:
    names = []
    for item in items or []:
        cls = item if isinstance(item, type) else type(item)
        label = getattr(item, "perm", None) or getattr(cls, "perm", None)
        names.append(f"{cls.__name__}({label})" if label else cls.__name__)
    return ", ".join(names) or "—"


def _walk(patterns, prefix=""):
    from django.urls import URLPattern, URLResolver

    for entry in patterns:
        route = prefix + str(entry.pattern)
        if isinstance(entry, URLResolver):
            yield from _walk(entry.url_patterns, route)
        elif isinstance(entry, URLPattern):
            yield route, entry.callback


def collect() -> list[dict]:
    """Retourne l'inventaire (une ligne par route API) à partir du résolveur d'URL."""
    from django.urls import get_resolver

    rows = []
    for route, callback in _walk(get_resolver().url_patterns):
        if route.startswith(EXCLUDED_PREFIXES):
            continue
        view = getattr(callback, "view_class", None) or getattr(callback, "cls", None)
        if view is None:
            rows.append({"route": "/" + route, "view": callback.__name__, "methods": "?", "auth": None,
                         "auth_label": "NON-DRF", "permissions": "—", "throttles": "—"})
            continue
        instance = view()
        methods = [m.upper() for m in HTTP_METHODS if hasattr(view, m)]
        if hasattr(instance, "get_throttles") and "get_throttles" in vars(view):
            throttle_label = _names(view.throttle_classes) + " (+ par méthode)"
        else:
            throttle_label = _names(view.throttle_classes)
        explicit_auth = "authentication_classes" in {k for c in view.__mro__ if c.__module__.startswith("apps.")
                                                    for k in vars(c)}
        rows.append({
            "route": "/" + route,
            "view": view.__name__,
            "methods": ", ".join(methods),
            "auth": explicit_auth,
            "auth_label": _names(view.authentication_classes) or "public",
            "permissions": _names(view.permission_classes),
            "throttles": throttle_label,
        })
    return sorted(rows, key=lambda r: r["route"])


def render(rows: list[dict]) -> str:
    lines = [
        "# Inventaire des routes API — SyAnBank (v1)",
        "",
        "> Fichier **généré** par `python tools/api_inventory.py` — ne pas éditer à la main.",
        "> OWASP API9 : toute route exposée doit figurer ici ; un test échoue en cas de dérive.",
        "> Version d'API : `X-API-Version: 1` (en-tête de chaque réponse). Hôtes : backend `.env` `ALLOWED_HOSTS`,",
        "> IA `.env` `AI_BASE_URL`. Admin Django (`/django-admin/`) hors inventaire : désactivé en production.",
        "",
        "| Route | Méthodes | Vue | Authentification | Permissions | Limites de débit |",
        "|---|---|---|---|---|---|",
    ]
    for r in rows:
        lines.append(f"| `{r['route']}` | {r['methods']} | {r['view']} | {r['auth_label']} | "
                     f"{r['permissions']} | {r['throttles']} |")
    lines.append("")
    return "\n".join(lines)


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()

    sys.path.insert(0, str(ROOT / "backend"))
    os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings_test")
    import django

    django.setup()
    content = render(collect())
    if args.check:
        current = OUTPUT.read_text(encoding="utf-8") if OUTPUT.exists() else ""
        if current != content:
            print("docs/API_INVENTORY.md n'est pas à jour : lancer python tools/api_inventory.py")
            return 1
        print("Inventaire à jour.")
        return 0
    OUTPUT.write_text(content, encoding="utf-8", newline="\n")
    print(f"{OUTPUT.relative_to(ROOT)} : {content.count(chr(10)) - 9} routes")
    return 0


if __name__ == "__main__":
    sys.exit(main())
