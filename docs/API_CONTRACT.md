# SyAnBank — Contrat d'API (v1.0)

> Référence partagée entre **SyAnBank Backend** (Ordinateur 1, `http://192.168.10.1:8000`),
> **SyAnBank AI Engine** (Ordinateur 2, `http://192.168.10.2:5001`) et le **frontend**.
> Les sections marquées 🔒 **À FIGER** doivent être validées par l'équipe IA avant la démo.

---

## 0. Conventions

| Sujet | Règle |
|---|---|
| Transport | REST JSON, `Content-Type: application/json`, UTF-8 |
| Auth inter-services | `Authorization: Bearer <SERVICE_API_KEY>` (les deux sens) |
| Auth client/admin | `Authorization: Bearer <token>` obtenu via `POST /api/auth/login` |
| Montants | **chaînes décimales** à 2 décimales (`"1500.00"`), jamais de float |
| Dates | ISO 8601 avec fuseau (`2026-12-18T15:16:36.261413+00:00`) |
| Identifiants | UUID v4 (chaînes) ; références métier `TX-…`, `INC-…`, `CUS-…` |
| Traçabilité | `X-Request-ID` accepté et renvoyé ; propagé sur les appels sortants |
| Idempotence | `Idempotency-Key` (virements) ; `action_id` (actions IA) |
| Score de risque | 🔒 `risk_score` ∈ **[0, 100]** (décimal, 2 décimales) |
| Signature (option) | 🔒 `X-SyAnBank-Timestamp` + `X-SyAnBank-Signature`, voir §0.1 |
| Limites | corps ≤ 64 Ko (`413`), profondeur JSON ≤ 8, `parameters` d'action ≤ 2 Ko / profondeur 4 |
| Champs inconnus | 🔒 **refusés** (`400 VALIDATION_ERROR`, « Propriété non autorisée ») sur toutes les entrées : n'envoyer que les champs documentés |
| Quotas | `429 RATE_LIMITED` par identité et par fonction (`THROTTLE_*` dans `.env`) : login 10/min, virement 10/min, OTP 10/min, actions IA 120/min, global 300/min |
| Version | `X-API-Version: 1` sur chaque réponse ; inventaire des routes : [API_INVENTORY.md](API_INVENTORY.md) |

**Format d'erreur uniforme**

```json
{ "error": { "code": "INSUFFICIENT_FUNDS", "message": "Solde insuffisant", "details": {} },
  "request_id": "e2cc03a6340f401cbd93eea19db33575" }
```

### 0.1 Signature HMAC des requêtes inter-services (OWASP A08) 🔒 À FIGER

Activée par `AI_SIGN_REQUESTS=true` (banque → IA) et `REQUIRE_SIGNED_SERVICE_REQUESTS=true` (IA → banque).
Elle s'ajoute au Bearer, elle ne le remplace pas.

```
X-SyAnBank-Timestamp: 1797606000                       # epoch, en secondes
X-SyAnBank-Signature: hex(HMAC_SHA256(SERVICE_API_KEY, "<timestamp>.<METHOD>.<path>.<sha256_hex(body)>"))
```
`path` est le chemin avec sa query string (ex. `/api/actions/execute`). Un écart d'horloge de plus de 300 s, une signature
déjà vue (rejeu) ou un corps modifié donnent `401`, plus un événement `INVALID_SIGNATURE` CRITICAL.
Implémentation de référence en Python : [backend/apps/core/signing.py](../backend/apps/core/signing.py).

Codes HTTP : `400` validation · `401` authentification · `403` interdit/politique · `404` introuvable ·
`409` conflit d'état / idempotence · `422` règle métier · `423` accès verrouillé · `429` limité · `503` indisponible.

---

## 1. Énumérations 🔒 À FIGER

| Domaine | Valeurs |
|---|---|
| Transaction | `PENDING_ANALYSIS`, `PENDING_VERIFICATION`, `SUSPENDED`, `COMPLETED`, `REJECTED`, `FAILED` |
| Session | `ACTIVE`, `REVOKED`, `EXPIRED` |
| Compte | `ACTIVE` (tout permis), `RESTRICTED` (débits interdits), `BLOCKED` (débits et crédits interdits) |
| Incident | `OPEN`, `INVESTIGATING`, `CONTAINED`, `RESOLVED`, `FALSE_POSITIVE` · type `FRAUD` \| `CYBER` |
| Niveau de risque | `LOW`, `MEDIUM`, `HIGH`, `CRITICAL` |
| Décision IA | `ALLOW`, `SUSPEND`, `REJECT`, `VERIFY` |
| Action (statut) | `PENDING`, `SUCCESS`, `FAILED` |
| Vérification | `PENDING`, `CONFIRMED`, `DENIED`, `EXPIRED` |
| Cible d'action | `SESSION`, `CUSTOMER`, `ACCOUNT`, `TRANSACTION`, `IP`, `INCIDENT` |
| Événement sécurité | `LOGIN_SUCCESS`, `LOGIN_FAILED`, `ACCOUNT_LOCKED`, `LOGIN_WHILE_LOCKED`, `SUSPICIOUS_INPUT`, `RATE_LIMITED`, `TRANSFER_VELOCITY`, `SESSION_ANOMALY`, `LOGIN_IP_THROTTLED`, `INVALID_SERVICE_CREDENTIALS`, `INVALID_SIGNATURE`, `ACCESS_DENIED`, `AGENT_ACTION_THROTTLED`, `INTEGRITY_VIOLATION`, `API_THROTTLED`, `BENEFICIARY_ENUMERATION`, `BENEFICIARY_ADDED`, `STEP_UP_FAILED`, `CUSTOMER_REGISTERED` |
| Type de transaction | `TRANSFER`, `PAYMENT` (paiement commerçant) |

Source : [backend/apps/core/enums.py](../backend/apps/core/enums.py).

---

## 2. Banque → IA (appels SORTANTS, implémentés par l'équipe IA)

Base : `AI_BASE_URL` · Timeout : `AI_TIMEOUT_SECONDS` (fraude) / `AI_EVENT_TIMEOUT_SECONDS` (événements).
**Minimisation** : aucun mot de passe, PIN, OTP, jeton, cookie, SQL ou entrée brute n'est jamais envoyé
(contrôle bloquant `assert_minimized` côté banque). Les numéros de compte sont masqués.

### 2.1 `GET /health`
Réponse `200` attendue (contenu libre). Utilisé par `GET /health?deep=1` et `/api/admin/ai/status`.

### 2.2 `POST /api/analyze/fraud` — synchrone, bloquant pour le virement

**Requête**
```json
{
  "schema_version": "1.0",
  "transaction_id": "0b6f…-uuid",
  "reference": "TX-20261218-E090F645",
  "type": "TRANSFER",
  "amount": "3000.00",
  "currency": "USD",
  "channel": "WEB",
  "created_at": "2026-12-18T15:16:40+00:00",
  "customer_id": "uuid",
  "source_account": { "id": "uuid", "masked_number": "**************0001", "status": "ACTIVE" },
  "destination_account": { "id": "uuid", "masked_number": "**************0001", "status": "ACTIVE", "same_customer": false },
  "client_ip": "10.0.0.10",
  "device_id": "web-abc",
  "context": {
    "account_age_days": 120,
    "account_status": "ACTIVE",
    "account_monitored": false,
    "balance_ratio": "0.1200",
    "avg_amount_30d": "250.00",
    "tx_count_last_hour": 1,
    "tx_count_last_24h": 3,
    "new_beneficiary": true,
    "failed_logins_24h": 0,
    "beneficiary_added_hours_ago": 2.5
  }
}
```

**Réponse 🔒 À FIGER** (validée strictement ; non conforme ⇒ traitée comme IA indisponible)
```json
{
  "analysis_id": "fraud-7f3a…",
  "decision": "VERIFY",
  "risk_score": 45,
  "risk_level": "MEDIUM",
  "reasons": ["MONTANT_ELEVE", "NOUVEAU_BENEFICIAIRE"],
  "recommended_actions": ["NOTIFY_ADMIN"]
}
```
Obligatoires : `analysis_id`, `decision`, `risk_score` ∈ [0,100], `risk_level`. Optionnels : `reasons[]`, `recommended_actions[]` (informatif).

**Effet côté banque**

| Décision | Statut transaction | Argent |
|---|---|---|
| `ALLOW` | `COMPLETED` si les contrôles sous verrou passent, sinon `FAILED` | débit/crédit atomiques |
| `VERIFY` | `PENDING_VERIFICATION` + OTP client | aucun mouvement |
| `SUSPEND` | `SUSPENDED` (revue admin) | aucun mouvement |
| `REJECT` | `REJECTED` | aucun mouvement |
| IA indisponible / timeout / réponse invalide | reste `PENDING_ANALYSIS`, admin notifié, retry auto | aucun mouvement |

`risk_level` `HIGH`/`CRITICAL` ⇒ ouverture automatique d'un incident `FRAUD`.
⚠️ Une décision IA **ne contourne jamais** le solde, le statut des comptes ni le plafond journalier.

### 2.3 `POST /api/analyze/cyber` — asynchrone (outbox)

**Requête**
```json
{
  "schema_version": "1.0",
  "event_id": "uuid",
  "event_type": "SUSPICIOUS_INPUT",
  "severity": "HIGH",
  "occurred_at": "2026-12-18T15:17:10+00:00",
  "source_ip": "10.6.6.6",
  "path": "/api/auth/login",
  "customer_id": null,
  "session_id": null,
  "details": { "indicators": ["SQLI"], "fields": ["body.username"], "method": "POST" }
}
```
`details` selon l'événement : `LOGIN_FAILED` → `{known_user, failed_count, device_id}` ; `ACCOUNT_LOCKED` → `{customer_id, failed_count}` ;
`RATE_LIMITED` → `{requests_per_minute, limit}` ; `TRANSFER_VELOCITY` → `{customer_id, transfers_last_hour, limit}`.

**Réponse 🔒 À FIGER**
```json
{
  "analysis_id": "cyber-91b2…",
  "risk_score": 80,
  "risk_level": "HIGH",
  "threat_type": "INJECTION_ATTEMPT",
  "recommended_actions": [
    { "action_type": "RATE_LIMIT_SOURCE", "target_type": "IP", "target_id": "10.6.6.6",
      "parameters": { "duration_minutes": 30 }, "reason": "Tentative d'injection" }
  ]
}
```
`HIGH`/`CRITICAL` ⇒ incident `CYBER`. Les `recommended_actions` ne sont **pas** exécutées par la banque :
l'agent IA doit appeler `POST /api/actions/execute` (§3.1).

### 2.4 `POST /api/events/action-result` — après chaque action exécutée
```json
{
  "schema_version": "1.0",
  "action_id": "act-123",
  "action_type": "RATE_LIMIT_SOURCE",
  "target": { "type": "IP", "id": "10.6.6.6" },
  "incident_id": "INC-20261218-A1B2C3",
  "status": "SUCCESS",
  "verified": true,
  "state": { "scope": "IP", "value": "10.6.6.6", "expires_at": "2026-12-18T15:47:10+00:00" },
  "error_code": null,
  "error_message": null,
  "executed_at": "2026-12-18T15:17:10+00:00"
}
```

### 2.5 `POST /api/events/client-response` — réponse du client à une vérification
```json
{
  "schema_version": "1.0",
  "verification_id": "uuid",
  "transaction_id": "uuid",
  "customer_id": "uuid",
  "response": "CONFIRMED",
  "attempts": 1,
  "requested_by": "AI",
  "responded_at": "2026-12-18T15:16:58+00:00"
}
```
`response` ∈ `CONFIRMED` | `DENIED` | `EXPIRED`. Le code OTP n'est jamais transmis.

Les événements §2.3 à §2.5 sont livrés au moins une fois (*at-least-once*), avec un backoff exponentiel et au plus
`AI_OUTBOX_MAX_ATTEMPTS` tentatives. **Côté IA, il faut les dédupliquer** par `event_id`, `action_id` ou `verification_id`.

---

## 3. IA → Banque (appels ENTRANTS, implémentés par le backend)

Auth : `Authorization: Bearer <SERVICE_API_KEY>`. Tout autre jeton ⇒ `401`.

### 3.1 `POST /api/actions/execute`

**Requête**
```json
{
  "action_id": "act-2026-0001",
  "action_type": "SUSPEND_TRANSACTION",
  "target_type": "TRANSACTION",
  "target_id": "TX-20261218-E090F645",
  "reason": "Score de fraude critique",
  "incident_id": "INC-20261218-A1B2C3",
  "parameters": {},
  "requested_by": "fraud-agent"
}
```
- `action_id` : clé d'idempotence, `[A-Za-z0-9-_:.]{8,64}`. Même `action_id` et même payload ⇒ résultat rejoué
  (en-tête `Idempotent-Replayed: true`). Même `action_id` avec un payload différent ⇒ `409 IDEMPOTENCY_CONFLICT`.
- `target_id` : UUID, ou identifiant métier (`TX-…`, numéro de compte, `CUS-…`, IP).

**Politique (whitelist + cibles + bornes)**

| `action_type` | Cibles autorisées | `parameters` | Effet vérifié (`verified`) |
|---|---|---|---|
| `REVOKE_SESSION` | SESSION | — | session ≠ `ACTIVE` |
| `REVOKE_ALL_SESSIONS` | CUSTOMER, ACCOUNT | — | 0 session active |
| `SUSPEND_TRANSACTION` | TRANSACTION | — | statut = `SUSPENDED` (depuis `PENDING_*` uniquement) |
| `REJECT_TRANSACTION` | TRANSACTION | — | statut = `REJECTED` (depuis `PENDING_*` / `SUSPENDED`) |
| `RESTRICT_ACCOUNT` | ACCOUNT | — | statut ∈ {`RESTRICTED`, `BLOCKED`} (ne rétrograde jamais `BLOCKED`) |
| `RATE_LIMIT_SOURCE` | IP, CUSTOMER, ACCOUNT | `duration_minutes` 1–`ACTION_MAX_RATE_LIMIT_MINUTES` (défaut 60) | règle active en base ; IP de `PROTECTED_IPS` refusées |
| `REQUEST_VERIFICATION` | TRANSACTION | — | transaction `PENDING_VERIFICATION` + vérification `PENDING` |
| `NOTIFY_CLIENT` | CUSTOMER, ACCOUNT, TRANSACTION | `message`, `title`, `severity` | notification persistée |
| `NOTIFY_ADMIN` | toutes | `message`, `title`, `severity` | notification persistée |
| `MONITOR_ACCOUNT` | ACCOUNT | `duration_hours` 1–`ACTION_MAX_MONITOR_HOURS` (défaut 24) | surveillance active |

Un agent ne peut **que restreindre** : aucune action ne débite, ne crédite, ne débloque ni n'approuve.

**Réponse `200`** (y compris en cas d'échec métier, pour donner l'état réel)
```json
{
  "action_id": "act-2026-0001",
  "action_type": "SUSPEND_TRANSACTION",
  "target": { "type": "TRANSACTION", "id": "TX-20261218-E090F645" },
  "incident_id": "INC-20261218-A1B2C3",
  "status": "FAILED",
  "verified": false,
  "result_state": { "transaction_id": "uuid", "status": "COMPLETED" },
  "error": { "code": "INVALID_TRANSITION", "message": "Transition COMPLETED → SUSPENDED interdite" },
  "reason": "Score de fraude critique",
  "parameters": {},
  "requested_by": "fraud-agent",
  "created_at": "…", "completed_at": "…"
}
```
`status = SUCCESS` **si et seulement si** `verified = true`, c'est-à-dire si l'état réel de la cible a été relu en base après exécution.
Codes d'erreur possibles : `POLICY_DENIED`, `PROTECTED_TARGET` (IP protégée, ou session/compte **administrateur**),
`INVALID_PARAMETER`, `TARGET_NOT_FOUND`, `INVALID_TRANSITION`, `NOT_VERIFIED`, `ACTION_RATE_EXCEEDED`
(disjoncteur : plus de `AI_ACTION_MAX_PER_MINUTE` actions par minute), `INTERNAL_ERROR`. Un payload mal formé (enum inconnue…) renvoie `400`.

### 3.2 `GET /api/actions/{action_id}`
Retourne la même structure (réconciliation après timeout côté IA).

### 3.3 `POST /api/incidents`
```json
{ "incident_type": "FRAUD", "risk_level": "HIGH", "title": "Réseau de mules", "description": "…",
  "ai_analysis_id": "fraud-7f3a", "transaction_id": "uuid", "customer_id": "uuid", "security_event_id": "uuid" }
```
`201` → incident (`reference` `INC-…`). Il est dédupliqué : une transaction n'a qu'un seul incident ouvert par type.

### 3.4 `GET /api/incidents/{reference}` · `GET /health`
`GET /health` sans clé : `{"status": "ok"|"down"}` uniquement. Avec la clé de service : détails (`checks`, mode IA) ;
`?deep=1` sonde aussi le moteur IA.

**Réponses IA (OWASP API10)** : `Content-Type: application/json` obligatoire, `analysis_id` conforme à
`^[A-Za-z0-9._:-]{1,64}$`, `reasons` ≤ 20 chaînes (tronquées à 120 car., caractères de contrôle retirés).
Titres et descriptions d'incident sont assainis avant affichage back-office.

---

## 4. API Frontend (RawSecure) — `Authorization: Bearer <token>`

Implémentée par `apps/web_api` (couche d'adaptation) selon le contrat du frontend :
[frontend/docs/API_CONTRACT_FRONTEND.md](../frontend/docs/API_CONTRACT_FRONTEND.md). Les réponses sont des objets
« plats » validés par Zod côté frontend ; les services bancaires (contrôles, IA, grand livre) restent ceux du backend.

**Conventions d'adaptation**
- Identifiants exposés : transaction = `reference` (`TX-…`), incident = `reference` (`INC-…`), utilisateur = `customer_ref`
  (staff : `ADM-{pk}`), autres = UUID.
- Statuts de transaction : `COMPLETED` → `EXECUTED`, `FAILED` → `REJECTED` (filtres inverses appliqués). Incident :
  `FALSE_POSITIVE` → `RESOLVED`.
- Erreurs : `{error_code, message, details, code, detail}` ; `401` avec `code` = `SESSION_REVOKED` / `SESSION_EXPIRED`
  (déconnexion côté frontend) ; `429` avec en-tête `Retry-After`.
- En-têtes lus : `X-Device-Id`, `Idempotency-Key` (rejeu ⇒ même transaction, en-tête `Idempotent-Replayed: true`).

| Méthode | Route | Description |
|---|---|---|
| POST | `/api/auth/login` | `{username, password}` → `{access_token, token_type, expires_in, user}` |
| POST | `/api/auth/register` | inscription (`SELF_REGISTRATION_ENABLED`) : crée client + compte à solde nul → `201` ; `409` doublon |
| GET | `/api/auth/me` | utilisateur courant (`role` `CLIENT`/`ADMIN`) |
| POST | `/api/auth/logout` | révoque la session (`204`) |
| GET | `/api/system/status` | état de l'IA (`ai_online`, latence), mode démo |
| GET | `/api/client/accounts` | comptes du client (`risk_level` dérivé du statut) |
| GET | `/api/client/transactions?page=&page_size=&status=` | débits du client + crédits **exécutés** reçus ; sur un crédit, `risk_level`, `ai_decision`, `ai_reason` sont masqués |
| POST | `/api/client/transfers` | `{account_id, beneficiary_id, amount, currency, description?}` — bénéficiaire ACTIF du client obligatoire |
| POST | `/api/client/payments` | `{account_id, biller, reference, amount, currency}` — commerçant résolu par nom ou code (`404` inconnu) |
| GET/POST | `/api/client/beneficiaries` | liste / ajout `{account_number, alias}` (garde anti-énumération API6, `409` doublon, `422` propre compte) |
| GET | `/api/client/notifications` · POST `…/{id}/read` · POST `…/read-all` | notifications |
| GET | `/api/client/sessions` · POST `…/{id}/revoke` | sessions du client (révoquer une session étrangère ⇒ `404`) |
| GET | `/api/client/verifications` | confirmations en attente |
| POST | `/api/client/verifications/{id}/respond` | `{response: CONFIRMED\|DENIED, password}` — step-up par mot de passe, 3 essais max (`422 STEP_UP_FAILED`, `remaining_attempts`) |

Tous les débits (virement, paiement) passent par `transaction_service` : contrôles locaux **avant** analyse IA, aucun
débit sans décision `ALLOW` (ou approbation humaine), Decimal partout.

## 5. API Back-office — utilisateur `is_staff`

Lecture : tout utilisateur `is_staff`. **Écriture : permission explicite requise** (OWASP API5), sinon `403` :

| Fonction | Permission |
|---|---|
| `intervene` `APPROVE` / `REJECT`, `approve` / `reject` | `transactions.approve_transaction` |
| `intervene` `RETRY`, `retry-analysis` | `transactions.retry_transaction_analysis` |
| statut de compte | `accounts.change_account_status` |
| révocation de session | `accounts.revoke_bank_session` |
| résolution d'incident | `security.manage_incident` |
| `outbox/flush` | `ai_integration.flush_outbox` |

**Routes du frontend** : `GET /api/admin/stats` · `GET /api/admin/charts?days=` · `GET /api/admin/ai-health` ·
`GET /api/admin/transactions?status=&page=` · `POST /api/admin/transactions/{reference}/intervene` `{decision, reason}`
(`409` si la transaction n'est ni `PENDING_ANALYSIS` ni `SUSPENDED`) · `GET /api/admin/incidents?status=` ·
`GET /api/admin/incidents/{reference}` · `POST /api/admin/incidents/{reference}/resolve` · `GET /api/admin/actions` ·
`GET /api/admin/feed` (décisions des agents fraude/cyber issues des analyses réelles).

**Mode démo** (`DEMO_MODE=true`, interdit si `DJANGO_DEBUG=false` — check E010) : `POST /api/demo/scenarios/{id}/run`
(`normal`, `suspicious`, `brute-force`, `sql-injection`, `adaptive`, `combined`, `contest` — exécutés via les vrais
services), `POST /api/demo/exercises/{id}/run` (exercice de cyber-résilience **Red → Blue → Purple** : rejoue
l'attaque, observe la réponse défensive réelle, rejoue un parcours légitime, et calcule MTTD / MTTR / score de
résilience ; aucun outil offensif, aucun correctif automatique), `POST /api/demo/ai-availability` `{available}` (force l'IA hors ligne), `POST /api/demo/reset`
(déverrouille les personas, conserve l'audit). Hors mode démo : `404`.

Un super-utilisateur a toutes les permissions. `seed_demo` crée `operateur` (groupe « Opérateurs risque ») et `analyste` (lecture seule).

**Routes d'exploitation** : `GET /api/admin/dashboard` · `GET /api/admin/ai/status` · `POST /api/admin/outbox/flush` ·
`GET /api/admin/transactions?status=&risk_level=&ai_decision=` · `GET /api/admin/transactions/{id}` ·
`POST /api/admin/transactions/{id}/retry-analysis` · `POST …/approve` `{reason}` · `POST …/reject` `{reason}` ·
`GET /api/admin/accounts?status=` · `POST /api/admin/accounts/{id}/status` `{status, reason}` ·
`POST /api/admin/sessions/{id}/revoke` · `GET /api/admin/security-events` · `GET /api/admin/rate-limits` ·
`GET /api/admin/agent-actions` · `GET /api/admin/notifications` · `GET /api/admin/audit` · `GET /api/admin/audit/verify` ·
`GET /api/admin/integrity` (chaîne d'audit + réconciliation du grand livre).
Les sessions admin durent 15 min et sont liées à l'IP : un changement d'IP entraîne la révocation.

`approve` est l'**intervention humaine** prévue quand l'IA est en panne. Elle passe par les mêmes contrôles bancaires sous verrou que l'IA.

---

## 6. Points de couplage à valider avec l'équipe IA

1. **Échelle de `risk_score`** : [0, 100]. Si l'IA produit [0, 1], il faut le convertir côté IA ou modifier `contracts._risk_score`.
2. **Champs obligatoires des réponses** `analyze/fraud` et `analyze/cyber` (§2.2, §2.3).
3. **Enums** : statuts d'incident et types d'événements de sécurité (§1).
4. **Identifiants de cible** acceptés par `/api/actions/execute` : UUID ou identifiant métier.
5. **Clé partagée** : une seule `SERVICE_API_KEY` dans les deux sens, ou deux clés (`AI_SERVICE_API_KEY` pour le sortant) ?
6. **Timeout fraude** : 5 s par défaut. Le virement attend la réponse ; au-delà, il passe en `PENDING_ANALYSIS`.
7. **Déduplication côté IA** des événements livrés *at-least-once* (§2.4, §2.5).
8. **Signature HMAC** (§0.1) : date d'activation commune ; NTP synchronisé sur les deux machines.
9. **Nouveaux `event_type` cyber** (§1) : l'IA doit accepter les types inconnus sans échouer.
10. **Payloads stricts** (§0) : tout champ non documenté envoyé à `/api/actions/execute` ou `/api/incidents` est refusé (`400`). Le simulateur s'y conforme ; l'IA réelle doit faire de même.
11. **Rotation de clé** : nouvelle clé dans `SERVICE_API_KEY`, ancienne dans `SERVICE_API_KEYS_PREVIOUS` le temps que l'IA bascule, puis retrait.
12. **Quota des actions IA** : 120 requêtes/min sur `/api/actions/execute` (`THROTTLE_AGENT_ACTION`) en plus du disjoncteur métier (60 actions/min) ; au-delà, `429` : l'IA doit temporiser.
13. **`Content-Type: application/json`** obligatoire sur toutes les réponses de l'IA, et `analysis_id` alphanumérique (`._:-`), ≤ 64 car.
14. **Nouveaux champs/valeurs (intégration frontend)** : `type: "PAYMENT"` dans `analyze/fraud` ; `context.beneficiary_added_hours_ago`
    (nombre d'heures depuis l'ajout du bénéficiaire, `null` s'il n'est pas enregistré) ; événements cyber `BENEFICIARY_ADDED`,
    `STEP_UP_FAILED`, `CUSTOMER_REGISTERED`. L'IA doit les accepter (champs additifs).
