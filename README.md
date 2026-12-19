# hackathon_UPC_2026_2027
IA agentique au service de la cyber-résilience bancaire. – Des agents intelligents pour attaquer, défendre et protéger nos banques.

## SyAnBank — Backend (Ordinateur 1)

Monolithe modulaire **Django 5.2 + Django REST Framework**, PostgreSQL (MySQL et SQLite sont aussi supportés).
Le moteur IA (**SyAnBank AI Engine**, Ordinateur 2) est externe : le backend fournit les clients HTTP,
les contrats JSON, les endpoints d'intégration et un **simulateur IA** pour travailler hors ligne.

```
.
├── backend/
│   ├── manage.py
│   ├── config/                    settings (env), urls, wsgi/asgi, settings_test
│   └── apps/
│       ├── core/                  enums, erreurs, auth Bearer (client/service), middlewares sécurité, /health
│       ├── accounts/              clients, comptes, sessions — auth_service, session_service, account_service
│       ├── transactions/          virements, grand livre — transaction_service
│       ├── security/              événements, incidents, rate limits, vérifications OTP — security_service, verification_service
│       ├── ai_integration/        ai_client (HTTP + mock), contrats, payloads minimisés, outbox
│       ├── actions/               POST /api/actions/execute — action_service, policies
│       ├── audit/                 journal immuable chaîné SHA-256
│       ├── notifications/         notifications client et admin
│       ├── backoffice/            API admin /api/admin/* (utilisateurs, audit, rate limits, approbations)
│       └── web_api/               couche d'adaptation pour le frontend RawSecure : /api/auth, /api/client,
│                                  /api/admin (stats, incidents, flux IA), /api/system, /api/demo
├── database/                      schema.sql (généré), README
├── docs/API_CONTRACT.md           contrat banque ↔ IA ↔ frontend
├── frontend/                      frontend RawSecure (React + Vite) — contrat : frontend/docs/API_CONTRACT_FRONTEND.md
├── tests/                         190 tests : OWASP Top 10:2025, API Security Top 10 2023, contrat frontend (37)
├── docs/SECURITY.md               couverture OWASP Top 10:2025 + API Security Top 10 2023 + checklist de production
├── docs/API_INVENTORY.md          inventaire généré des routes (tools/api_inventory.py)
├── tools/mock_ai_server.py        simulateur HTTP du moteur IA (:5001)
├── tools/export_schema.py         export DDL sans base active
├── .env.example
└── requirements.txt
```

Correspondance avec l'architecture cible : `routes` → `urls.py` · `controllers` → `views.py` · `models` → `models.py` ·
`services/{ai_client,transaction_service,security_service,action_service}` → `apps/*/services/` · `middleware` → `apps/core/middleware/`.

### Démarrage

```bash
python -m venv .venv
.venv/Scripts/activate                 # Linux/macOS : source .venv/bin/activate
pip install --require-hashes -r requirements.lock   # dépendances vérifiées par hash
pip install -r requirements-dev.txt                 # tests + pip-audit (dev uniquement)
cp .env.example .env                   # adapter DB_*, SERVICE_API_KEY, AI_BASE_URL

cd backend
python manage.py migrate
python manage.py seed_demo
python manage.py runserver 0.0.0.0:8000
python manage.py maintenance --loop 15     # second terminal : retry IA, outbox, expiration des OTP
```

### Lancer backend + frontend ensemble

```bash
# 1. Backend (.env : DEMO_MODE=true pour le panneau démo, DJANGO_DEBUG=true)
cd backend && python manage.py migrate && python manage.py seed_demo && python manage.py runserver 0.0.0.0:8000

# 2. (optionnel) simulateur IA HTTP : AI_MODE=http, AI_BASE_URL=http://localhost:5001
python tools/mock_ai_server.py --auto-act

# 3. Frontend : créer frontend/.env (non versionné) avec
#      VITE_USE_MOCKS=false
#      VITE_API_BASE_URL=http://localhost:8000
#      VITE_DEMO_MODE=true
cd frontend && npm ci && npm run dev        # http://localhost:5173
```

Pour travailler **sans l'Ordinateur 2**, deux options :
- `AI_MODE=mock` : simulateur in-process (`AI_MOCK_FAIL=true` simule une panne de l'IA) ;
- `AI_MODE=http` + `AI_BASE_URL=http://localhost:5001` + `python tools/mock_ai_server.py --auto-act` : simulateur HTTP
  qui rappelle aussi `/api/actions/execute`, pour démontrer la boucle agentique complète.

### Centre SOC — cyber-résilience (Red → Blue → Purple)

Dans l'espace administrateur, l'onglet **Cyber-résilience** (`/admin/resilience`, actif en mode démo) lance un exercice
qui enchaîne trois phases sur la sandbox et n'affiche **que** ce qui s'est réellement produit :

- **Red** rejoue une attaque contrôlée (scénarios et services réels) ;
- **Blue** observe la réponse défensive déjà produite — événements, décisions des agents, actions de confinement,
  incidents — et propose des recommandations **soumises à revue humaine** (aucun correctif automatique) ;
- **Purple** rejoue un virement légitime pour prouver la non-régression, puis calcule MTTD, MTTR et un score de résilience.

Les décisions des agents (`fraud_agent` / `cyber_agent`) proviennent de l'IA. En `AI_MODE=mock` (in-process), les
décisions et incidents s'affichent ; pour voir aussi les **actions de confinement exécutées** (colonne Blue), lancer
l'IA en HTTP avec rappel : `AI_MODE=http` + `python tools/mock_ai_server.py --auto-act`.

### Tests & sécurité

```bash
pytest                                                    # SQLite en mémoire, IA simulée
pip-audit -r requirements.lock --require-hashes --disable-pip   # vulnérabilités connues (OWASP A03)
python tools/api_inventory.py --check                     # inventaire des routes à jour (OWASP API9)
cd backend && python manage.py check --deploy --tag syanbank   # configuration (OWASP A02)
```

Les couvertures OWASP Top 10:2025 et OWASP API Security Top 10 2023 sont décrites dans [docs/SECURITY.md](docs/SECURITY.md).

Comptes de démo (`seed_demo`, mêmes personas que le frontend) — mot de passe client `RawSecure#2026`, staff `Admin#2026`
(surchargeables par `DEMO_PASSWORD` / `DEMO_ADMIN_PASSWORD`) :
clients `gmbuyi` (Grâce Mbuyi, USD + CDF), `pkabongo`, `jmukendi`, `ekasongo`, `nmbala`, `dngalula`,
`fmwamba` (RESTRICTED), `rnsimba` (BLOCKED) ; 5 commerçants (factures du formulaire de paiement) ;
staff `admin` (tous droits), `operateur` (écriture back-office), `analyste` (lecture seule).
Aucun historique de transactions n'est fabriqué : il se construit en utilisant l'application ou le panneau démo.

### Flux d'un virement

```
POST /api/client/transfers {account_id, beneficiary_id, amount, currency} (Idempotency-Key)
  → contrôles locaux : propriétaire, statut du compte, solde, plafond, rate limit   [aucun débit]
  → Transaction PENDING_ANALYSIS
  → POST {AI}/api/analyze/fraud (payload minimisé, timeout)
       ALLOW   → re-contrôles sous verrou → débit/crédit atomiques + grand livre → COMPLETED (ou FAILED)
       VERIFY  → PENDING_VERIFICATION → le client confirme ou refuse avec son mot de passe (step-up)
       SUSPEND → SUSPENDED (revue admin)       REJECT → REJECTED
       IA KO   → reste PENDING_ANALYSIS, admin notifié, retry auto, approbation manuelle possible
```

Le contrat complet et les points de couplage avec l'équipe IA sont dans [docs/API_CONTRACT.md](docs/API_CONTRACT.md).
