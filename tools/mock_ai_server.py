#!/usr/bin/env python
"""
Simulateur HTTP du SyAnBank AI Engine (remplace l'Ordinateur 2 pendant le dev).

    python tools/mock_ai_server.py                      # écoute sur MOCK_AI_HOST:MOCK_AI_PORT (0.0.0.0:5001)
    python tools/mock_ai_server.py --auto-act           # rappelle /api/actions/execute de la banque
    python tools/mock_ai_server.py --fail               # répond 503 partout (démo du fallback)

Endpoints (Bearer SERVICE_API_KEY) :
    GET  /health
    POST /api/analyze/fraud
    POST /api/analyze/cyber
    POST /api/events/action-result
    POST /api/events/client-response

Dépendances : bibliothèque standard uniquement. Les règles sont partagées avec
le backend (backend/apps/ai_integration/services/mock_rules.py).
"""
from __future__ import annotations

import argparse
import hmac
import json
import os
import sys
import threading
import urllib.request
import uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "backend" / "apps" / "ai_integration" / "services"))
import mock_rules  # noqa: E402


def load_env(path: Path) -> None:
    if not path.exists():
        return
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if line and not line.startswith("#") and "=" in line:
            key, value = line.split("=", 1)
            os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))


def make_handler(api_key: str, *, fail: bool = False, auto_act: bool = False, bank_url: str = "", log: bool = True):
    received_events: list[dict] = []

    class Handler(BaseHTTPRequestHandler):
        server_version = "SyAnBankMockAI/1.0"
        events = received_events

        def log_message(self, fmt, *args):  # noqa: D401
            if log:
                sys.stderr.write(f"[mock-ai] {self.address_string()} {fmt % args}\n")

        def _send(self, status: int, body: dict) -> None:
            data = json.dumps(body).encode()
            self.send_response(status)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

        def _authorized(self) -> bool:
            header = self.headers.get("Authorization", "")
            token = header[7:] if header.startswith("Bearer ") else ""
            return bool(api_key) and hmac.compare_digest(token.encode(), api_key.encode())

        def _json(self) -> dict:
            length = int(self.headers.get("Content-Length") or 0)
            return json.loads(self.rfile.read(length) or b"{}")

        def do_GET(self):
            if fail:
                return self._send(503, {"error": "mock en panne"})
            if self.path == "/health":
                return self._send(200, {"status": "ok", "engine": "mock-http"})
            self._send(404, {"error": "not found"})

        def do_POST(self):
            if fail:
                return self._send(503, {"error": "mock en panne"})
            if not self._authorized():
                return self._send(401, {"error": "unauthorized"})
            try:
                payload = self._json()
            except ValueError:
                return self._send(400, {"error": "invalid json"})

            if self.path == "/api/analyze/fraud":
                return self._send(200, mock_rules.analyze_fraud(payload))
            if self.path == "/api/analyze/cyber":
                result = mock_rules.analyze_cyber(payload)
                self._send(200, result)
                if auto_act and bank_url:
                    threading.Thread(target=_execute_actions, args=(bank_url, api_key, result), daemon=True).start()
                return None
            if self.path in ("/api/events/action-result", "/api/events/client-response"):
                received_events.append({"path": self.path, "payload": payload})
                return self._send(200, {"received": True})
            self._send(404, {"error": "not found"})

    return Handler


def _execute_actions(bank_url: str, api_key: str, analysis: dict) -> None:
    """Boucle agentique simulée : l'IA demande à la banque d'exécuter ses recommandations."""
    for rec in analysis.get("recommended_actions", []):
        body = {
            "action_id": f"mock-{uuid.uuid4().hex[:16]}",
            "action_type": rec["action_type"],
            "target_type": rec["target_type"],
            "target_id": rec["target_id"],
            "reason": rec.get("reason", "Recommandation IA (mock)"),
            "parameters": rec.get("parameters", {}),
        }
        data = json.dumps(body).encode()
        request = urllib.request.Request(
            f"{bank_url.rstrip('/')}/api/actions/execute", data=data, method="POST",
            headers={"Authorization": f"Bearer {api_key}", "Content-Type": "application/json",
                     **_sign(api_key, "POST", "/api/actions/execute", data)},
        )
        try:
            with urllib.request.urlopen(request, timeout=5) as response:
                sys.stderr.write(f"[mock-ai] action {body['action_type']} -> {response.read().decode()[:300]}\n")
        except Exception as exc:  # noqa: BLE001
            sys.stderr.write(f"[mock-ai] action {body['action_type']} en échec : {exc}\n")


def _sign(key: str, method: str, path: str, body: bytes) -> dict:
    """Signature HMAC compatible avec backend/apps/core/signing.py (OWASP A08)."""
    import hashlib
    import time

    ts = str(int(time.time()))
    material = f"{ts}.{method}.{path}.{hashlib.sha256(body).hexdigest()}"
    return {"X-SyAnBank-Timestamp": ts,
            "X-SyAnBank-Signature": hmac.new(key.encode(), material.encode(), hashlib.sha256).hexdigest()}


def make_server(host: str, port: int, api_key: str, **kwargs) -> ThreadingHTTPServer:
    return ThreadingHTTPServer((host, port), make_handler(api_key, **kwargs))


def main() -> None:
    load_env(ROOT / ".env")
    parser = argparse.ArgumentParser(description="Simulateur SyAnBank AI Engine")
    parser.add_argument("--host", default=os.environ.get("MOCK_AI_HOST", "0.0.0.0"))
    parser.add_argument("--port", type=int, default=int(os.environ.get("MOCK_AI_PORT", "5001")))
    parser.add_argument("--fail", action="store_true", help="Simule une IA en panne (503)")
    parser.add_argument("--auto-act", action="store_true", help="Exécute les actions recommandées sur la banque")
    parser.add_argument("--bank-url", default=os.environ.get("BANK_BASE_URL", "http://localhost:8000"))
    args = parser.parse_args()

    api_key = os.environ.get("AI_SERVICE_API_KEY") or os.environ.get("SERVICE_API_KEY", "")
    if not api_key:
        sys.exit("SERVICE_API_KEY manquant (.env)")
    server = make_server(args.host, args.port, api_key, fail=args.fail, auto_act=args.auto_act, bank_url=args.bank_url)
    print(f"Mock IA sur http://{args.host}:{args.port} (fail={args.fail}, auto_act={args.auto_act})")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
