"""
OWASP A02 — en-têtes de sécurité de l'API.

* Cache-Control: no-store  → aucune donnée bancaire en cache navigateur/proxy
* CSP stricte              → une API JSON ne charge jamais de ressource
* Permissions-Policy       → aucune capacité navigateur
"""

API_VERSION = "1"
API_CSP = "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"
PERMISSIONS_POLICY = "accelerometer=(), camera=(), geolocation=(), gyroscope=(), microphone=(), payment=(), usb=()"


class SecurityHeadersMiddleware:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        response = self.get_response(request)
        if not request.path.startswith("/django-admin/"):
            response.setdefault("Content-Security-Policy", API_CSP)
            response["Cache-Control"] = "no-store, max-age=0"
            response["Pragma"] = "no-cache"
        response.setdefault("Permissions-Policy", PERMISSIONS_POLICY)
        response.setdefault("X-Content-Type-Options", "nosniff")
        response.setdefault("Cross-Origin-Resource-Policy", "same-site")
        response["X-API-Version"] = API_VERSION  # OWASP API9 : version d'API explicite
        return response
