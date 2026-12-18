# Frontend SyAnBank

Ce dossier est **réservé au frontend** : choisis librement ta stack (React/Vite, Next.js, Vue…).
Le backend expose une API REST JSON. Tu n'as rien à modifier côté backend pour démarrer.

## Démarrer le backend en local (sans moteur IA)

```bash
# à la racine du dépôt
python -m venv .venv && .venv/Scripts/activate      # Windows (Linux/macOS : source .venv/bin/activate)
pip install -r requirements-dev.txt
cp .env.example .env    # puis mettre DB_ENGINE=sqlite et AI_MODE=mock pour travailler hors ligne
cd backend
python manage.py migrate
python manage.py seed_demo
python manage.py runserver 0.0.0.0:8000
```

Comptes de démo : `alice`, `bob`, `carine` (compte RESTRICTED), `david` (compte BLOCKED), avec le mot de passe `SyAnBank!2026`.
Le compte admin est `admin` / `AdminSyAnBank!2026`.

## CORS

Ajoute l'URL de ton serveur de dev dans `.env` :
`CORS_ALLOWED_ORIGINS=http://localhost:5173,http://localhost:3000`

## Authentification

```js
const r = await fetch(`${API}/api/auth/login`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ username, password }),
});
const { token, user } = await r.json();          // user.is_admin => écrans back-office
// ensuite sur chaque appel :
headers: { Authorization: `Bearer ${token}` }
```

Un `401` signifie que la session a expiré ou a été révoquée : redirige alors vers le login. Les causes possibles :
- inactivité (30 min, ou 15 min pour un admin) ;
- durée maximale de 8 h atteinte ;
- plus de 5 sessions ouvertes ;
- révocation par un agent IA ;
- changement d'IP pour un admin.

Garde le jeton **en mémoire**, pas dans `localStorage`, pour limiter son exposition en cas de XSS.
Envoie toujours `Content-Type: application/json`. Les corps de plus de 64 Ko sont refusés (`413`).

- N'envoie **que les champs documentés** : un champ inconnu est refusé (`400`, « Propriété non autorisée »).
- `429 RATE_LIMITED` : trop de requêtes (ex. 10 connexions ou 10 virements par minute) ; affiche un message
  « réessayez dans un instant » sans relancer en boucle.
- `GET /health` sans authentification ne renvoie que `{"status": "ok"}`.
- Un compte `analyste` voit le back-office mais reçoit `403` sur les actions (approuver, bloquer…) :
  masque ou désactive ces boutons quand l'appel renvoie `403`.

## Virement (points importants)

- Envoie le montant **en chaîne** (`"150.00"`), jamais en nombre flottant.
- L'en-tête **`Idempotency-Key`** est obligatoire. Génère `crypto.randomUUID()` une fois par tentative de
  virement et **réutilise-le** si tu dois renvoyer la requête (double clic, erreur réseau).
- Gère tous les statuts :

| Statut | UI suggérée |
|---|---|
| `COMPLETED` | succès |
| `PENDING_VERIFICATION` | afficher la saisie du code (OTP) → `POST /api/client/verifications/{pending_verification_id}/respond` |
| `PENDING_ANALYSIS` | « en cours d'analyse de sécurité, aucun débit effectué » |
| `SUSPENDED` | « suspendu pour vérification » |
| `REJECTED` / `FAILED` | afficher `failure_reason` |

En démo, avec `DEMO_OTP_IN_NOTIFICATION=true`, le code OTP apparaît dans `GET /api/client/notifications` (simulation d'SMS).

## Erreurs

Toutes les erreurs ont la même forme : `{ "error": { "code", "message", "details" }, "request_id" }`.
Affiche `error.message` à l'utilisateur et utilise `error.code` dans la logique de l'interface.

## Référence complète

[docs/API_CONTRACT.md](../docs/API_CONTRACT.md) : §4 pour l'API client, §5 pour le back-office.
