<<<<<<< HEAD
# RAWSECURE — Frontend

Interface web de **RawSecure** : banque en ligne protégée par un moteur IA multi-agents (fraud_agent, cyber_agent, response_agent).
Espace client (comptes, virements, paiements, centre de sécurité) et console administrateur (KPI, incidents en temps réel, actions des agents).

Ce dépôt ne contient **que le frontend**. Le backend FastAPI et le moteur IA sont développés à part. Le frontend fonctionne de deux façons :

- **avec le backend simulé** intégré (`VITE_USE_MOCKS=true`) : aucun serveur requis, idéal pour développer et pour la démo ;
- **avec le vrai backend** (`VITE_USE_MOCKS=false`) : aucune ligne de code métier à changer.

Stack : React 18, TypeScript strict, Vite, Tailwind, React Router 6, TanStack Query, Zustand, React Hook Form + Zod, Axios, Recharts, lucide-react.

---

## 1. Installation

Prérequis : **Node.js ≥ 20** (testé avec 22.12).

```bash
cd frontend
npm install
cp .env.example .env      # puis ajuster si besoin
npm run dev               # http://localhost:5173 (aussi exposé sur le réseau local)
```

> Poste sans droits d'installation : la version « zip » portable de Node fonctionne. Décompressez-la, puis ajoutez son dossier au `PATH` de la session (`export PATH="/c/chemin/vers/node:$PATH"` sous Git Bash).

| Commande | Rôle |
|---|---|
| `npm run dev` | Serveur de développement |
| `npm run build` | Vérification des types + build de production dans `dist/` |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run lint` | ESLint, zéro avertissement toléré (inclut les règles de frontières entre couches) |
| `npm run test` | Vitest + React Testing Library |
| `npm run format` | Prettier |
| `npm run check` | Contrôle complet : types + lint + tests + build |

### Avec `make` (recommandé)

Le [Makefile](Makefile) regroupe toutes les commandes. `make` (ou `make help`) affiche la liste complète. Sous Windows, lancez-le depuis **Git Bash**. Si Node est en version portable dans `~/tools/node`, il est trouvé automatiquement (sinon : `make dev NODE_DIR=/chemin/vers/node`).

| Commande | Rôle |
|---|---|
| `make install` | Crée `.env` s'il manque, puis installe les dépendances exactes (`npm ci`) |
| `make dev` / `make dev-lan` | Serveur de développement (local / accessible sur le réseau) |
| `make check` | Types + lint + tests + build : **à lancer avant chaque push** |
| `make mocks` | Bascule sur le backend simulé |
| `make real API=http://192.168.10.1:8000` | Bascule sur le vrai backend |
| `make demo-on` / `make demo-off` | Affiche ou masque le panneau de démonstration |
| `make outdated` | Liste les dépendances obsolètes |
| `make update-patch` / `make update` | Met à jour les correctifs / les versions mineures, puis lance `make check` |
| `make update-major` | Affiche les mises à jour majeures (à appliquer une par une) |
| `make audit` / `make audit-fix` | Audit de sécurité des dépendances |
| `make doctor` | Diagnostic : versions de Node et npm, dépendances, contenu de `.env` |
| `make clean` / `make reinstall` | Nettoyage / réinstallation complète |

Installer `make` sous Windows (une seule fois) : `winget install ezwinports.make`, puis rouvrir le terminal.

## 2. Variables d'environnement

Toutes sont lues dans un seul fichier : [src/core/infrastructure/env.ts](src/core/infrastructure/env.ts) (validées par Zod au démarrage).

| Variable | Exemple | Rôle |
|---|---|---|
| `VITE_API_BASE_URL` | `http://192.168.10.1:8000` | URL du **backend** RawSecure. Obligatoire si `VITE_USE_MOCKS=false`. Jamais l'URL du moteur IA. |
| `VITE_USE_MOCKS` | `true` | `true` : backend simulé en mémoire. `false` : appels HTTP réels. |
| `VITE_DEMO_MODE` | `true` | Affiche le panneau des 7 scénarios de démonstration. |
| `VITE_API_TIMEOUT_MS` | `15000` | Délai d'attente des requêtes HTTP. |

Aucun secret ne doit figurer dans ces variables : tout ce qui commence par `VITE_` est inclus dans le JavaScript envoyé au navigateur.

## 3. Démo

Comptes (backend simulé uniquement, affichés sur la page de connexion quand `VITE_USE_MOCKS=true` et `VITE_DEMO_MODE=true`) :

| Rôle | Identifiant | Mot de passe |
|---|---|---|
| Client (Grâce Mbuyi, Kinshasa) | `gmbuyi` | `RawSecure#2026` |
| Administrateur | `admin` | `Admin#2026` |

**Astuce pour le jury** : ouvrez l'espace client dans un onglet et la console admin dans un autre. L'état simulé est partagé entre onglets (localStorage `rawsecure.mockdb.v1`) : une transaction suspendue côté client apparaît en direct dans le flux d'incidents côté admin.

Le panneau « Démo » (bouton flottant) lance les scénarios du cahier des charges, coupe ou rétablit le moteur IA et réinitialise les données :

| # | Scénario | Résultat attendu |
|---|---|---|
| 1 | Transaction normale | ALLOW → contrôles bancaires → EXECUTED |
| 2 | Transaction suspecte | SUSPEND → vérification demandée au client |
| 3 | Force brute | CONTAIN → limitation de la source, sans bloquer la victime |
| 4 | Injection SQL | Rejet par validation + événement transmis au cyber_agent |
| 5 | Défense adaptative | FAILED → stratégie alternative → SUCCESS vérifié |
| 6 | Attaque combinée | Corrélation cyber + fraude → défense coordonnée |
| 7 | Contestation client | DENIED → session d'origine révoquée, compte surveillé |

Moteur IA coupé : les nouvelles opérations passent en `PENDING_ANALYSIS` avec le message « Analyse en cours, votre compte n'a pas été débité ». Un bandeau s'affiche, et l'administrateur peut intervenir manuellement.

## 4. Architecture

Organisation **par feature**, avec une clean architecture à l'intérieur de chaque feature :

```
         presentation  ──►  application  ──►  domain  ◄──  infrastructure
         (pages, forms,     (use cases,       (entités,     (DTO + Zod, mappers,
          composants)        hooks Query)      règles pures)  repos HTTP / mock)
                                    ▲
                     app/ (composition root) choisit Mock* ou Http*
```

```
src/
├── app/                 composition root : DI, providers, routes, layouts
├── core/
│   ├── domain/          statuts normalisés, Money (centimes entiers), AppError
│   ├── application/     conteneur d'injection typé (createToken, useInject)
│   ├── infrastructure/  env, client Axios + intercepteurs, token-store, logger
│   └── presentation/    design system noir et jaune (Button, StatusBadge, RiskBadge, Modal…)
├── features/
│   ├── auth/  accounts/  transactions/  beneficiaries/
│   ├── security-center/  admin-dashboard/  incidents/  demo-panel/
│   │   ├── domain/         entities/  repositories/ (interfaces)  rules/
│   │   ├── application/    use-cases/  hooks/
│   │   ├── infrastructure/ dto/  mappers/  http-*.repository.ts  mock-*.repository.ts
│   │   ├── presentation/   pages/  components/  forms/
│   │   └── index.ts        API publique de la feature
├── mocks/               backend simulé : banque en mémoire + moteur IA à règles
└── main.tsx
```

Règles appliquées par ESLint (`no-restricted-imports`, voir [eslint.config.js](eslint.config.js)) :

1. Une feature n'en importe une autre que via son `index.ts`.
2. Le domaine n'importe ni React, ni Axios, ni Zustand, ni l'infrastructure.
3. Les composants n'appellent jamais Axios.
4. Le choix mock / réel se fait **uniquement** dans [src/app/dependencies.ts](src/app/dependencies.ts).
5. Les DTO (snake_case) ne sortent pas de l'infrastructure : les mappers produisent des entités du domaine.
6. Toute réponse API est validée par Zod (`parseDto`) avant d'atteindre l'interface.

Sécurité côté navigateur :

- Le jeton n'est manipulé que dans [token-store.ts](src/core/infrastructure/token-store.ts) (`sessionStorage`).
- L'intercepteur Axios ajoute `Authorization`, et gère les cas 401 (déconnexion avec message « session révoquée » ou « expirée »), 403, 429 (`Retry-After`), 5xx et timeout.
- `dangerouslySetInnerHTML` est interdit par ESLint : toute donnée affichée est traitée comme du texte non fiable.
- Chaque virement et paiement porte une `Idempotency-Key` générée côté client, réutilisée en cas de nouvel essai.

## 5. Ajouter une feature

1. Créer `src/features/<nom>/` avec les quatre couches.
2. **domain** : entités, interface `XxxRepository`, règles pures (testées avec Vitest).
3. **infrastructure** : schéma Zod du DTO, mapper DTO → entité, `HttpXxxRepository` (via `http()`), `MockXxxRepository` (via `mockApi`).
4. **application** : un jeton `createToken<XxxRepository>('XxxRepository')`, des use cases, puis des hooks TanStack Query qui récupèrent le dépôt avec `useInject(token)`.
5. **presentation** : pages et composants qui n'utilisent que les hooks.
6. `index.ts` : exporter uniquement ce dont `app/` et les autres features ont besoin.
7. Enregistrer les deux implémentations dans `app/dependencies.ts` et ajouter les routes dans `app/router.tsx`.

## 6. Passer du backend simulé au vrai backend

1. Vérifier que le backend respecte [docs/API_CONTRACT_FRONTEND.md](docs/API_CONTRACT_FRONTEND.md) (routes, champs `snake_case`, codes d'erreur, en-têtes CORS).
2. Dans `.env` :
   ```env
   VITE_USE_MOCKS=false
   VITE_API_BASE_URL=http://<ip-du-backend>:8000
   VITE_DEMO_MODE=false   # ou true si le backend expose /api/demo/*
   ```
3. Relancer `npm run dev`. Aucun autre changement n'est nécessaire.

En cas d'écart de format, l'écran concerné affiche une erreur « réponse invalide » et la console de développement indique la route et le champ fautifs. On corrige alors le backend ou le schéma Zod correspondant dans `features/<nom>/infrastructure/dto/`.

## 7. Tests

```bash
npm run test
```

- Règles du domaine : montants, décisions de transaction, robustesse du mot de passe, compte à rebours de vérification, chronologie des incidents.
- Use cases des transactions (avec un dépôt factice).
- React Testing Library : formulaire de virement (filtrage par devise, validation, solde insuffisant, conversion en centimes) et `StatusBadge` / `RiskBadge`.
- Backend simulé : les scénarios du cahier des charges, l'idempotence et l'indisponibilité du moteur IA.
=======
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
>>>>>>> a095231daafd6cae30782809be4073627b5c0fe72d932c840b01cb7ce2d57c2b
