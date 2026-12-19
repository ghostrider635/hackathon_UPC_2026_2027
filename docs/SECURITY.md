# SyAnBank — Sécurité : couverture OWASP Top 10:2025 et OWASP API Security Top 10 2023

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

---

# Couverture OWASP API Security Top 10 — 2023

L'édition **2023** est la version en vigueur du Top 10 *API* (le « Top 10:2025 » ci-dessus est celui des
applications web). Chaque contrôle est vérifié dans [tests/test_owasp_api_2023.py](../tests/test_owasp_api_2023.py),
une classe de tests par catégorie.

| # | Catégorie API 2023 | Contrôles en place | Où |
|---|---|---|---|
| **API1** | Broken Object Level Authorization | Tout objet client est lu via le propriétaire authentifié (`customer=request.user.customer`) : compte, historique, virement, vérification, notification. Objet d'autrui : `404` (on ne révèle pas son existence). Compte source d'un virement contrôlé avant tout débit. Identifiants UUID v4 non devinables. | `*/views.py`, `transaction_service.create_transfer` |
| **API2** | Broken Authentication | Voir A07 (verrouillage, sessions bornées, Argon2id). Schémas séparés : un jeton client n'est jamais accepté comme clé de service. Clé de service ≥ 32 car. (contrôle de démarrage), comparée en temps constant, **rotation sans coupure** via `SERVICE_API_KEYS_PREVIOUS`. Signature HMAC + anti-rejeu en option. | `core/authentication.py`, `core/checks.py` |
| **API3** | Broken Object Property Level Authorization | **Liste blanche des propriétés en entrée** : `StrictInputSerializer` refuse tout champ inconnu (`400`) — impossible d'injecter `status`, `balance`, `is_staff`, `risk_score`… (mass assignment). En sortie, sérialiseurs dédiés : la vue client n'expose ni score IA, ni motifs, ni empreintes de jeton. | `core/serializers.py`, `*/serializers.py` |
| **API4** | Unrestricted Resource Consumption | Quotas DRF par identité (utilisateur / service / IP) **et par fonction** : login, virement, OTP, actions IA, opérations admin lourdes (vérif. d'audit, intégrité, outbox) — dépassement `429 RATE_LIMITED` + événement `API_THROTTLED`. Limite IP globale, corps ≤ 64 Ko, JSON ≤ 8 niveaux, pagination fixe (50), réponses IA ≤ 256 Ko, sonde `?deep=1` réservée au service. | `core/throttling.py`, `config/settings.py::API_THROTTLE_RATES` |
| **API5** | Broken Function Level Authorization | `is_staff` ne suffit plus pour **écrire** : chaque fonction back-office exige une permission Django explicite (`approve_transaction`, `retry_transaction_analysis`, `change_account_status`, `revoke_bank_session`, `manage_incident`, `flush_outbox`). Rôles de démo : `admin` (tout), `operateur` (groupe « Opérateurs risque »), `analyste` (lecture seule). Client et service n'atteignent aucune route admin. | `core/permissions.py::HasBankPermission`, `backoffice/views.py` |
| **API6** | Unrestricted Access to Sensitive Business Flows | Flux virement : idempotence, plafond journalier, vélocité horaire, OTP borné, débit seulement après analyse et contrôles. **Anti-énumération des bénéficiaires** : au-delà de `BENEFICIARY_LOOKUP_MAX_FAILURES` comptes destinataires inconnus, les virements du client sont bloqués (`429`) et un événement `BENEFICIARY_ENUMERATION` part vers l'IA. Une décision IA `ALLOW` ne contourne jamais le solde. | `security_service.ensure_beneficiary_lookup_allowed` |
| **API7** | Server Side Request Forgery | Le backend n'appelle **qu'une** destination, fixée par `.env` (`AI_BASE_URL`) et validée au démarrage (schéma http(s), sans identifiants, query ni fragment : erreur `E007`). Chemins sortants constants. Aucune entrée client ne contient d'URL. Redirections et proxys implicites refusés. | `core/checks.py`, `ai_integration/services/ai_client.py` |
| **API8** | Security Misconfiguration | Voir A02. En plus : `/health` public réduit à `{"status"}` (détails réservés au service), CORS joker interdit (`E008`), JSON uniquement (`415` sinon), méthodes non déclarées `405`, clés de rotation faibles refusées (`E009`). | `core/views.py`, `core/checks.py` |
| **API9** | Improper Inventory Management | **Inventaire généré** des 52 routes (méthodes, authentification, permissions, quotas) : [docs/API_INVENTORY.md](API_INVENTORY.md), produit par `tools/api_inventory.py`. Un test échoue si une route apparaît sans être inventoriée, ou sans authentification explicite. En-tête `X-API-Version: 1` sur chaque réponse. Admin Django désactivé hors DEBUG. | `tools/api_inventory.py`, `core/middleware/security_headers.py` |
| **API10** | Unsafe Consumption of APIs | Les réponses de l'IA sont des **entrées non fiables** : TLS vérifié, pas de redirection, `Content-Type: application/json` exigé, taille bornée, contrat validé (enums, `risk_score` ∈ [0,100], `analysis_id` en liste blanche), textes assainis (contrôles, bidi, balises, longueur), action IA soumise à la politique et aux contrôles bancaires. **Disjoncteur** : après `AI_CIRCUIT_FAILURE_THRESHOLD` échecs, l'IA est court-circuitée `AI_CIRCUIT_OPEN_SECONDS` (repli sûr immédiat, aucun débit). | `ai_integration/services/{ai_client,contracts}.py`, `core/utils.py::clean_text` |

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

DEMO_MODE=false                                  # panneau démo : refusé en production (E010)
```

Puis : `python manage.py check --deploy --fail-level ERROR` doit retourner 0 problème.

## Intégration du frontend RawSecure (`apps/web_api`)

- **Step-up par mot de passe** : une transaction `VERIFY` se confirme ou se refuse avec le mot de passe du client
  (vérifié par Argon2id). Chaque échec consomme un essai (3 max) et produit un événement `STEP_UP_FAILED` analysé par
  l'agent cyber ; au 3ᵉ échec la vérification passe `DENIED` et la transaction est suspendue. Le mot de passe n'est
  jamais transmis à l'IA ni journalisé (l'audit ne garde que le mode de preuve).
- **Confidentialité des virements reçus** (API1/API3) : le destinataire voit uniquement les crédits **exécutés**, sans
  `risk_level`, `ai_decision`, `ai_reason` ni incident de l'émetteur.
- **Inscription libre** : quota dédié `THROTTLE_REGISTER`, validateurs de mot de passe Django, désactivable
  (`SELF_REGISTRATION_ENABLED=false`) ; le compte créé a un solde nul.
- **Ajout de bénéficiaire** : soumis à la garde anti-énumération (API6) ; événement `BENEFICIARY_ADDED` ; l'âge du
  bénéficiaire est transmis à l'IA (`beneficiary_added_hours_ago`).
- **Exercice de cyber-résilience (`apps/web_api/resilience.py`)** : `POST /api/demo/exercises/{scénario}/run`
  enchaîne trois phases sur la sandbox — *Red* rejoue une attaque contrôlée via les services réels, *Blue*
  **observe** la réponse défensive déjà produite (événements, décisions IA, actions de confinement, incidents) et
  émet des recommandations **soumises à revue humaine**, *Purple* rejoue un virement légitime pour prouver la
  non-régression puis calcule MTTD, MTTR et un score de résilience transparent. Aucun outil offensif n'est piloté,
  aucune cible hors sandbox, aucun correctif ni fichier modifié automatiquement. Comme tout `/api/demo/*`, la surface
  est absente hors `DEMO_MODE`.
- **Mode démo** : `/api/demo/*` répond `404` hors `DEMO_MODE`, exige une session, n'efface jamais l'audit ;
  `DEMO_MODE` avec `DJANGO_DEBUG=false` bloque le démarrage (`E010`).

## Limites connues (hors périmètre hackathon)

- **Pas de MFA administrateur.** Mitigations : liste blanche d'IP, TTL de 15 min, session liée à l'IP.
- **Compteurs anti brute-force en cache mémoire (par processus).** En multi-instance, il faut Redis (`CACHES`). Les verrous persistants des clients restent en base.
- **Démo en HTTP sur le LAN.** L'intégrité est assurée par la signature HMAC. La **confidentialité**, elle, exige TLS (reverse proxy).
- **La détection d'entrées malveillantes reste une défense en profondeur.** La protection principale contre l'injection est l'ORM paramétré combiné à la validation stricte.
