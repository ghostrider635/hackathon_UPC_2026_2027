# Contrat d'API attendu par le frontend RAWSECURE

Ce document liste **exactement** ce que le frontend RawSecure appelle sur le backend FastAPI, et la forme des réponses qu'il accepte.
Chaque réponse est validée côté frontend par un schéma Zod (`features/*/infrastructure/dto/*.dto.ts`). Une réponse qui ne respecte pas le schéma déclenche une erreur `INVALID_RESPONSE`, et l'écran affiche un état d'erreur au lieu de données fausses.

> Le frontend ne parle **jamais** au moteur IA. Il ne connaît que le backend.
> Le backend simulé (`src/mocks/`) applique ce contrat à la lettre : il sert d'implémentation de référence exécutable.

## 1. Conventions générales

| Sujet | Règle |
|---|---|
| Base URL | `VITE_API_BASE_URL` (ex. `http://192.168.10.1:8000`) |
| Format | JSON, champs en `snake_case` |
| Montants | Chaîne décimale (`"150.00"`) ou nombre. Le frontend les convertit en centimes entiers. |
| Devises | `"USD"` ou `"CDF"` uniquement |
| Dates | ISO 8601 avec fuseau (`2026-12-18T14:05:00Z`) |
| Champs optionnels | `null` ou absent sont acceptés (`nullish`) |
| CORS | Autoriser l'origine du frontend et les en-têtes `Authorization`, `Idempotency-Key`, `X-Device-Id` |

### En-têtes envoyés par le frontend

| En-tête | Quand | Valeur |
|---|---|---|
| `Authorization` | Toute requête après connexion | `Bearer <token>` |
| `X-Device-Id` | Toutes les requêtes | Identifiant stable de l'appareil (UUID, stocké localement) |
| `Idempotency-Key` | `POST /api/client/transfers` et `/payments` | UUID généré par le client. **Il est réutilisé si l'utilisateur relance la même opération** (le backend doit renvoyer la transaction existante, sans nouveau débit). |

### Erreurs

Corps attendu (format FastAPI `HTTPException` compatible) :

```json
{ "detail": "Message lisible en français", "code": "SESSION_REVOKED" }
```

Le frontend lit le message dans `message` ou `detail` (chaîne, ou objet `{message, code}`), et le code dans `error_code`, `code` ou `detail.code`.

| Statut | Comportement du frontend |
|---|---|
| `401` | Déconnexion immédiate, retour à `/login`. Code `SESSION_REVOKED` → « Votre session a été révoquée par la sécurité RawSecure » ; `SESSION_EXPIRED` → « Session expirée ». Exception : un 401 sur `/api/auth/login` affiche juste « identifiants invalides ». |
| `403` | Message « Accès refusé », pas de déconnexion |
| `404` | État « introuvable » |
| `409` | Conflit (ex. compte restreint, transaction déjà traitée) : le message du backend est affiché |
| `422` | Erreur de validation : le message du backend est affiché |
| `429` | « Trop de tentatives » ; l'en-tête **`Retry-After`** (secondes) est lu et affiché |
| `5xx`, timeout (`VITE_API_TIMEOUT_MS`), réseau | Message générique et bouton « Réessayer » |

## 2. Authentification

### `POST /api/auth/login`
Requête : `{ "username": "gmbuyi", "password": "…", "device_id": "…" }`

Réponse 200 :
```json
{
  "token": "≥16 caractères",
  "session_id": "SES-0001",
  "expires_at": "2026-12-18T16:00:00Z",
  "user": {
    "id": "USR-GMBUYI", "full_name": "Grâce Mbuyi", "email": "g.mbuyi@example.cd",
    "username": "gmbuyi", "role": "CLIENT", "status": "ACTIVE",
    "country": "RD Congo", "city": "Kinshasa"
  }
}
```
`role` ∈ `CLIENT | ADMIN` (décide de la redirection vers `/app` ou `/admin`). `status` ∈ `ACTIVE | DISABLED`.
Erreurs : `401` identifiants invalides, `429` + `Retry-After` (force brute), `400/422` entrée invalide (ex. injection SQL détectée).

### `POST /api/auth/register`
Requête : `{ "full_name", "email", "username", "password" }` → Réponse : l'objet `user` ci-dessus.

### `GET /api/auth/me`
Réponse : l'objet `user`. Appelé au chargement de l'application pour restaurer la session.

### `POST /api/auth/logout`
Pas de corps. Réponse ignorée (le jeton local est effacé dans tous les cas).

## 3. Espace client

### `GET /api/client/accounts`
```json
[{ "id": "ACC-GMBUYI-USD", "account_number": "RS-CD-1000-523400-USD", "label": "Compte courant",
   "balance": "15000.00", "currency": "USD", "status": "ACTIVE", "risk_level": "LOW",
   "updated_at": "…" }]
```
`status` ∈ `ACTIVE | RESTRICTED | BLOCKED` ; `risk_level` ∈ `LOW | MEDIUM | HIGH | CRITICAL`.

### `GET /api/client/transactions`
Paramètres : `page` (≥1), `page_size`, `status?`, `type?` (`TRANSFER | PAYMENT`), `search?`.
```json
{ "items": [Transaction], "total": 42, "page": 1, "page_size": 10 }
```

Objet **Transaction** :
```json
{
  "id": "TX-0042", "account_id": "ACC-GMBUYI-USD", "account_number": "RS-CD-…",
  "beneficiary_id": "BEN-…", "counterparty": "Jonathan Mukendi", "holder_name": "Jonathan Mukendi",
  "description": "Frais scolaires", "amount": "150.00", "currency": "USD",
  "transaction_type": "TRANSFER", "channel": "WEB", "direction": "DEBIT",
  "status": "EXECUTED", "risk_level": "LOW", "ai_decision": "ALLOW",
  "ai_reason": "Montant habituel; Bénéficiaire connu", "incident_id": null,
  "fraud_confirmed": false, "created_at": "…", "updated_at": "…"
}
```
- `status` ∈ `PENDING_ANALYSIS | APPROVED | EXECUTED | SUSPENDED | REJECTED | PENDING_VERIFICATION`
- `ai_decision` ∈ `ALLOW | VERIFY | SUSPEND | REJECT` (ou `null` si pas encore analysée)
- `channel` ∈ `WEB | MOBILE | AGENCE` ; `direction` ∈ `DEBIT | CREDIT` (défaut `DEBIT`)
- `ai_reason` : raisons séparées par `;` ou retours à la ligne, affichées en liste. **Texte brut, jamais de HTML.**

### `POST /api/client/transfers` (en-tête `Idempotency-Key` obligatoire)
Requête : `{ "account_id", "beneficiary_id", "amount": "150.00", "currency": "USD", "description": null }`
Réponse : **Transaction**. L'écran de résultat dépend de `status` :

| Statut renvoyé | Message affiché |
|---|---|
| `EXECUTED` / `APPROVED` | Virement effectué |
| `PENDING_VERIFICATION` | Vérification requise : lien vers le Centre de sécurité |
| `SUSPENDED` | Suspendue par l'IA, aucun débit |
| `REJECTED` | Bloquée, aucun débit |
| `PENDING_ANALYSIS` | « Analyse en cours, votre compte n'a pas été débité » |

**Moteur IA indisponible** : le backend doit répondre `200` avec `status: "PENDING_ANALYSIS"` (pas une erreur 5xx) et ne pas débiter le compte.

### `POST /api/client/payments` (en-tête `Idempotency-Key`)
Requête : `{ "account_id", "merchant": "SNEL", "reference": "FAC-2026-12" | null, "amount", "currency" }` → **Transaction**.

### `GET /api/client/beneficiaries`
```json
[{ "id": "BEN-…", "alias": "Jonathan", "account_number": "RS-CD-1002-523662-USD",
   "holder_name": "Jonathan Mukendi", "currency": "USD", "status": "ACTIVE", "created_at": "…" }]
```
Un bénéficiaire créé il y a moins de 24 h est marqué « nouveau » (calculé à partir de `created_at`).

### `POST /api/client/beneficiaries`
Requête : `{ "account_number": "RS-CD-XXXX-XXXXXX-USD", "alias": "…" }` → l'objet bénéficiaire.
Format de compte validé côté client : `^RS-CD-\d{4}-\d{6}-(USD|CDF)$`.

### Notifications
- `GET /api/client/notifications` →
  `[{ "id", "title", "message", "type", "is_read": false, "created_at" }]`, `type` ∈ `INFO | SECURITY | TRANSACTION | VERIFICATION | ADMIN | ESCALATION` (une valeur inconnue devient `INFO`).
- `POST /api/client/notifications/{id}/read` : réponse ignorée.
- `POST /api/client/notifications/read-all` : réponse ignorée.

### Sessions
- `GET /api/client/sessions` →
  `[{ "id", "ip_address", "device_id", "device_label", "country", "status", "created_at", "expires_at", "revoked_at", "current": true }]`, `status` ∈ `ACTIVE | REVOKED | EXPIRED`. `current` marque la session de la requête.
- `POST /api/client/sessions/{id}/revoke` : réponse ignorée. Révoquer la session courante entraîne un `401 SESSION_REVOKED` à la requête suivante.

La liste des **appareils** est déduite des sessions (regroupement par `device_id`) : pas d'endpoint dédié.

### Vérifications (transactions suspectes)
- `GET /api/client/verifications` →
```json
[{ "id": "VER-…", "transaction_id": "TX-…", "incident_id": "INC-…", "status": "PENDING",
   "expires_at": "…", "responded_at": null, "created_at": "…",
   "transaction": { "id", "amount", "currency", "counterparty", "transaction_type", "status", "ai_reason", "created_at" } }]
```
`status` ∈ `PENDING | CONFIRMED | DENIED | EXPIRED`. Le compte à rebours est calculé à partir de `expires_at`.
- `POST /api/client/verifications/{id}/respond`
  Requête : `{ "response": "CONFIRMED" | "DENIED", "password": "…" }` (contrôle d'identité renforcé).
  Réponse : l'objet vérification mis à jour. Mot de passe faux → **`403` ou `422`** avec un message, jamais `401` : tout `401` hors `/api/auth/login` déconnecte le client.

### `GET /api/system/status` (client et admin)
```json
{ "bank": "OK", "ai_engine": { "available": false, "latency_ms": null, "last_checked": "…" } }
```
`available: false` affiche le bandeau « Moteur IA indisponible ». `null` signifie « état inconnu ».

### `GET /api/client/security/sim-status` — échange de carte SIM (à implémenter côté backend)
Arnaque très répandue en RDC : le fraudeur obtient un duplicata de la carte SIM du client chez l'opérateur
pour recevoir ses SMS et codes de confirmation. Le signal vient de l'opérateur (ex. API « SIM Swap » de la
GSMA Open Gateway / CAMARA, proposée par Orange, Airtel ou Vodacom).

```json
{
  "phone_masked": "+243 81 *** **01",
  "sim_changed_at": "2026-12-19T09:00:00+00:00",
  "protection_until": "2026-12-22T09:00:00+00:00"
}
```
- `phone_masked` : **toujours masqué**, jamais le numéro complet. `null` si aucun numéro n'est connu.
- `sim_changed_at` : dernier échange signalé, ou `null`.
- `protection_until` : fin de la surveillance renforcée décidée par la banque (le frontend utilise 72 h en simulation), ou `null`.
- Dates ISO 8601 **avec fuseau**.

Tant que `now < protection_until`, l'espace client affiche un bandeau rouge « Changement de carte SIM détecté ».
**Tant que cette route n'existe pas (réponse `404`), le frontend n'affiche rien et ne signale aucune erreur.**

Côté agents, il est attendu (même logique que le backend simulé du frontend) :
1. un événement de sécurité `SIM_SWAP` transmis au `cyber_agent` → incident de type `SIM_SWAP` (libellé « Échange de carte SIM ») ;
2. pendant la période de protection, le `fraud_agent` ajoute le motif `CHANGEMENT_SIM_RECENT` (déjà traduit par le frontend : « Carte SIM changée récemment : technique classique pour détourner les codes de confirmation ») ;
3. une notification au client et à l'administrateur.

## 4. Espace administrateur (rôle `ADMIN`, sinon `403`)

### `GET /api/admin/stats`
Tous les champs sont des entiers ≥ 0, sauf `protected_funds_usd` (décimal) :
`clients, transactions_total, transactions_authorized, transactions_suspended, transactions_rejected, transactions_pending_analysis, fraud_confirmed, protected_funds_usd, attacks_detected, sessions_revoked, accounts_restricted, incidents_open, incidents_total, ai_decisions, actions_success, actions_failed, verifications_confirmed, verifications_denied, verifications_pending`.

### `GET /api/admin/charts?days=14`
```json
{
  "transactions_by_day": [{ "date": "2026-12-18", "executed": 12, "suspended": 2, "rejected": 1, "pending": 0 }],
  "risk_distribution": [{ "risk_level": "HIGH", "count": 4 }],
  "attacks_by_type": [{ "type": "BRUTE_FORCE", "count": 3 }],
  "protected_funds": [{ "date": "2026-12-18", "amount_usd": "8500.00" }]
}
```

### `GET /api/admin/ai-health`
`{ "available": true, "latency_ms": 84, "last_checked": "…", "last_error": null, "url": "http://…" }` (lu toutes les 5 s).

### `GET /api/admin/transactions`
Mêmes paramètres et même réponse paginée que la route client, mais sur tous les clients.

### `POST /api/admin/transactions/{id}/intervene`
Requête : `{ "decision": "APPROVE" | "REJECT" | "RETRY_ANALYSIS", "reason": "…" }` (motif obligatoire).
Autorisé seulement si la transaction est en `PENDING_ANALYSIS` ou `SUSPENDED`, sinon `409`. Réponse : **Transaction** mise à jour.

### Incidents
- `GET /api/admin/incidents?status=OPEN` (paramètre facultatif) → `[Incident]`
```json
{ "id": "INC-0007", "user_id": "USR-…", "user_name": "Grâce Mbuyi", "transaction_id": "TX-…",
  "session_id": "SES-…", "incident_type": "COMBINED_ATTACK", "severity": "CRITICAL",
  "status": "CONTAINED", "ai_reason": "…", "created_at": "…", "resolved_at": null, "actions_count": 4 }
```
`status` ∈ `OPEN | INVESTIGATING | CONTAINED | RESOLVED | ESCALATED`.

- `GET /api/admin/incidents/{id}` → détail utilisé pour la chronologie :
```json
{
  "incident": Incident,
  "events": [{ "id", "event_type", "ip_address", "country", "details": "texte ou objet", "severity", "created_at" }],
  "decisions": [AIDecision],
  "actions": [AgentAction],
  "verifications": [{ "id", "status", "created_at", "responded_at" }],
  "transaction": { "id", "amount", "currency", "status", "counterparty", "holder_name" } | null
}
```
- `POST /api/admin/incidents/{id}/resolve` → Incident mis à jour.

### `GET /api/admin/actions?limit=100` → `[AgentAction]`
```json
{ "id": "ACT-…", "incident_id": "INC-…", "agent_name": "response_agent",
  "action_type": "REVOKE_ALL_SESSIONS", "target_type": "USER", "target_id": "USR-…",
  "reason": "…", "status": "SUCCESS", "verified": true, "message": "…",
  "error_code": null, "created_at": "…", "verified_at": "…" }
```
`status` ∈ `PENDING | SUCCESS | FAILED`. `verified` indique que le backend a relu l'état réel de la cible après l'action.

### `GET /api/admin/feed?limit=30` → `[AIDecision]` (flux temps réel, lu toutes les 5 s)
```json
{ "id": "DEC-…", "created_at": "…", "agent": "fraud_agent", "incident_id": "INC-…",
  "subject_type": "TRANSACTION", "subject_id": "TX-…",
  "decision": "SUSPEND", "threat_type": "UNUSUAL_AMOUNT", "risk_level": "HIGH",
  "reason": "…", "recommended_actions": ["SUSPEND_TRANSACTION", "REQUEST_VERIFICATION"],
  "results": [{ "action_id": "ACT-…", "action_type": "SUSPEND_TRANSACTION", "status": "SUCCESS", "verified": true }] }
```
- `subject_type` ∈ `TRANSACTION | SECURITY_EVENT | ACTION_RESULT | CLIENT_RESPONSE`
- `decision` ∈ `ALLOW | VERIFY | SUSPEND | REJECT | CONTAIN | MONITOR | ADAPT | ESCALATE` (une valeur inconnue devient `MONITOR`)

## 5. Démonstration (uniquement si le backend l'expose ; le panneau n'apparaît que si `VITE_DEMO_MODE=true`)

| Méthode | Route | Corps | Réponse |
|---|---|---|---|
| POST | `/api/demo/scenarios/{id}/run` | aucun | `{ "scenario_id", "steps": [{ "label", "status": "done\|info\|warning" }], "incident_id", "transaction_id" }` |
| POST | `/api/demo/ai-availability` | `{ "available": false }` | `{ "ai_available": false }` |
| POST | `/api/demo/reset` | aucun | ignorée |

`{id}` ∈ `normal | suspicious | brute-force | sql-injection | adaptive | combined | contest | sim-swap`.

`sim-swap` (à ajouter côté backend) : l'opérateur signale un échange de SIM sur le compte de démonstration, puis un
virement de 2 500 USD vers un nouveau bénéficiaire est tenté depuis une IP de Kinshasa (`41.x`) et un nouvel appareil.
Résultat attendu : virement non exécuté, motif `CHANGEMENT_SIM_RECENT`, incident relié à l'alerte SIM.

## 6. Ce que le frontend n'envoie jamais

- Aucun secret, aucune clé d'API, aucune URL du moteur IA.
- Le mot de passe n'est envoyé qu'à `/api/auth/login`, `/api/auth/register` et `/verifications/{id}/respond`. Il n'est jamais stocké ni journalisé.
- Le jeton est conservé en `sessionStorage`, dans un seul module (`core/infrastructure/token-store.ts`).
