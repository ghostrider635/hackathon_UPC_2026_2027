"""Parseur JSON qui lit les nombres décimaux en `Decimal` (jamais en float)."""
import codecs
import json
from decimal import Decimal

from django.conf import settings
from rest_framework.exceptions import ParseError
from rest_framework.parsers import JSONParser


class DecimalJSONParser(JSONParser):
    def parse(self, stream, media_type=None, parser_context=None):
        parser_context = parser_context or {}
        encoding = parser_context.get("encoding", settings.DEFAULT_CHARSET)
        try:
            data = json.load(codecs.getreader(encoding)(stream), parse_float=Decimal)
        except (ValueError, RecursionError) as exc:
            raise ParseError("JSON invalide") from exc
        if _depth(data) > settings.JSON_MAX_DEPTH:  # OWASP A10 : structures anormalement imbriquées
            raise ParseError("JSON trop imbriqué")
        return data


def _depth(obj, level: int = 1) -> int:
    if isinstance(obj, dict):
        return max((_depth(v, level + 1) for v in obj.values()), default=level)
    if isinstance(obj, list):
        return max((_depth(v, level + 1) for v in obj), default=level)
    return level
