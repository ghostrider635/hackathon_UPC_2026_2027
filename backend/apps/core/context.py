"""Contexte de requête (request_id) propagé aux logs, à l'audit et aux appels IA."""
import contextvars
import logging

_request_id: contextvars.ContextVar[str | None] = contextvars.ContextVar("request_id", default=None)


def set_request_id(value: str | None) -> contextvars.Token:
    return _request_id.set(value)


def reset_request_id(token: contextvars.Token) -> None:
    _request_id.reset(token)


def current_request_id() -> str | None:
    return _request_id.get()


class RequestIdLogFilter(logging.Filter):
    def filter(self, record: logging.LogRecord) -> bool:
        record.request_id = current_request_id() or "-"
        return True


class LogInjectionFilter(logging.Filter):
    """OWASP A05/A09 — neutralise CR/LF et caractères de contrôle (forge de lignes de log)."""

    _TABLE = {i: f"\\x{i:02x}" for i in range(32) if i not in (9,)}
    _TABLE.update({10: "\\n", 13: "\\r"})

    def _clean(self, value):
        return value.translate(self._TABLE) if isinstance(value, str) else value

    def filter(self, record: logging.LogRecord) -> bool:
        if isinstance(record.msg, str):
            record.msg = self._clean(record.msg)
        if isinstance(record.args, tuple):
            record.args = tuple(self._clean(a) for a in record.args)
        elif isinstance(record.args, dict):
            record.args = {k: self._clean(v) for k, v in record.args.items()}
        return True
