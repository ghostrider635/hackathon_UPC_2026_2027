# SyAnBank — Sécurité : couverture OWASP Top 10:2025

Chaque contrôle est vérifié par un test automatisé dans
[tests/test_owasp_2025.py](../tests/test_owasp_2025.py), une classe de tests par catégorie.
La suite complète passe avec `pytest`. Les contrôles de configuration se lancent avec
`python manage.py check --deploy --tag syanbank`.

| # | Catégorie 2025 | Contrôles en place | Où |
|---|---|---|---|
| **A01** | Broken Access Control | Authentifications séparées : jeton client, jeton admin `is_staff`, clé de service. Données client filtrées par propriétaire (pas d'IDOR, 404 et non 403). `/django-admin/` désactivé hors DEBUG. Liste blanche d'IP pour l'admin (`ADMIN_ALLOWED_IPS`). Un agent IA ne peut pas viser une session ou un compte administrateur (`PROTECTED_TARGET`). Les agents ne font que restreindre : ni débit, ni crédit, ni déblocage. | `core/permissions.py`, `core/middleware/security.py::AdminSurfaceMiddleware`, `actions/services/action_service.py::_guard_privileged` |
| **A02** | Security Misconfiguration | Contrôles au démarrage qui **bloquent** une config de prod dangereuse : clé faible, `*` dans `ALLOWED_HOSTS`, OTP de démo, clé partagée avec `SECRET_KEY`. En-têtes : CSP `default-src 'none'`, `Cache-Control: no-store`, `X-Frame-Options: DENY`, Permissions-Policy, COOP, CORP, `Referrer-Policy: no-referrer`. Cookies `Secure`, `HttpOnly`, `SameSite=Strict`. HSTS configurable. CORS restreint à une liste d'origines. Pas d'API navigable. Erreurs JSON génériques. | `core/checks.py`, `core/middleware/security_headers.py`, `config/settings.py` |
| **A03** | Software Supply Chain Failures | `requirements.lock` épingle **toutes** les dépendances, y compris transitives, avec hash SHA-256 (`pip install --require-hashes`). `pip-audit` en CI. Dependabot. CI GitHub en permissions minimales. Simulateur IA en bibliothèque standard uniquement. | `requirements.lock`, `.github/` |
| **A04** | Cryptographic Failures | Mots de passe en **Argon2id**. Jetons de session de 256 bits stockés en SHA-256. OTP stocké en HMAC-SHA256. Clés comparées en temps constant. TLS toujours vérifié vers l'IA (`AI_TLS_CA_BUNDLE`), redirections et proxys implicites refusés. Aucun secret en dur. | `config/settings.py`, `accounts/services/session_service.py`, `ai_integration/services/ai_client.py` |
| **A05** | Injection | ORM paramétré uniquement. Validation stricte en liste blanche (regex) des identifiants, devises, descriptions et noms d'utilisateur. Détection SQLi / XSS / traversal / commande avec blocage, journalisation de l'indicateur seulement (jamais de la valeur brute). Filtre anti-injection de logs (CR/LF). | `core/middleware/security.py`, `*/serializers.py`, `core/context.py::LogInjectionFilter` |
| **A06** | Insecure Design | Débit uniquement après contrôles locaux sous verrou : une décision IA ne contourne jamais le solde, le statut ou le plafond. Idempotence. Plafond journalier, vélocité, OTP borné (3 essais, 10 min). **Disjoncteur** des actions IA (`AI_ACTION_MAX_PER_MINUTE`). Paramètres d'action bornés en taille et en profondeur. | `transactions/services/transaction_service.py`, `actions/services/action_service.py::_circuit_breaker` |
| **A07** | Authentication Failures | Verrouillage par identifiant pour **tous** les comptes : inconnus et admins ont la même réponse, donc pas d'énumération. Verrou persistant pour les clients. Limitation par IP contre le credential stuffing. Sessions avec TTL glissant (15 min admin / 30 min client) et durée absolue de 8 h. Nombre de sessions actives borné. Changement d'IP : anomalie envoyée à l'IA ; pour un admin, session révoquée. Mot de passe protégé dans les traces (`sensitive_variables`). | `accounts/services/auth_service.py`, `accounts/services/session_service.py`, `security/services/security_service.py` |
| **A08** | Software or Data Integrity Failures | Signature **HMAC** des requêtes inter-services (horodatage, méthode, chemin, hash du corps) avec anti-rejeu. Réponses IA validées par contrat. Audit chaîné SHA-256. Tables `audit_logs` et `ledger_entries` append-only (triggers). **Réconciliation du grand livre** (`/api/admin/integrity` + `maintenance`) avec alerte critique en cas de violation. | `core/signing.py`, `core/authentication.py`, `transactions/services/integrity_service.py` |
| **A09** | Security Logging & Alerting Failures | Journalisation des échecs d'authentification et d'autorisation sur les surfaces sensibles. Clé de service invalide ou signature invalide : CRITICAL + alerte admin. Déduplication anti-inondation. Événements envoyés à l'IA (données minimisées). `X-Request-ID` propagé. Audit immuable. | `core/exceptions.py::_log_access_failure`, `security_service.record_event_throttled` |
| **A10** | Mishandling of Exceptional Conditions | Repli sûr : toute erreur de l'IA, même inattendue, laisse le virement en `PENDING_ANALYSIS` sans débit. Contrôle de rate limit indisponible : réponse 503 (refus par défaut). Taille de corps bornée (64 Ko, 413). Profondeur JSON bornée. Filtres invalides : 400 et non 500. Réponses IA bornées. Aucune trace technique renvoyée. | `transaction_service.run_fraud_analysis`, `core/parsers.py`, `core/exceptions.py`, `backoffice/views.py::FilteredListView` |

## Checklist de mise en production

```env
DJANGO_DEBUG=false
DJANGO_SECRET_KEY=<secrets.token_urlsafe(64)>
SERVICE_API_KEY=<secrets.token_urlsafe(40)>      # différente de SECRET_KEY
DEMO_OTP_IN_NOTIFICATION=false
AI_SIGN_REQUESTS=true
REQUIRE_SIGNED_SERVICE_REQUESTS=true             # à activer en même temps que l'équipe IA
ADMIN_ALLOWED_IPS=192.168.10.50                  # poste(s) d'administration
DJANGO_ADMIN_ENABLED=false
# Avec un TLS (reverse proxy) :
SECURE_SSL_REDIRECT=true
SECURE_HSTS_SECONDS=31536000
SECURE_PROXY_SSL_HEADER_ENABLED=true
SILENCED_SYSTEM_CHECKS=
```

Puis : `python manage.py check --deploy --fail-level ERROR` doit retourner 0 problème.

## Limites connues (hors périmètre hackathon)

- **Pas de MFA administrateur.** Mitigations : liste blanche d'IP, TTL de 15 min, session liée à l'IP.
- **Compteurs anti brute-force en cache mémoire (par processus).** En multi-instance, il faut Redis (`CACHES`). Les verrous persistants des clients restent en base.
- **Démo en HTTP sur le LAN.** L'intégrité est assurée par la signature HMAC. La **confidentialité**, elle, exige TLS (reverse proxy).
- **La détection d'entrées malveillantes reste une défense en profondeur.** La protection principale contre l'injection est l'ORM paramétré combiné à la validation stricte.
