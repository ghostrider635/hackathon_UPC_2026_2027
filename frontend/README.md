# RAWSECURE — Frontend

Interface web de **RawSecure** : banque en ligne protégée par un moteur IA multi-agents (fraud_agent, cyber_agent, response_agent).
Espace client (comptes, virements, paiements, centre de sécurité) et console administrateur (KPI, incidents en temps réel, actions des agents).

Ce dépôt ne contient **que le frontend**. Le backend (Django, dossier `backend/` de ce dépôt) et le moteur IA sont développés à part. Le frontend fonctionne de deux façons :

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

## Brancher sur le backend SyAnBank

Créer `frontend/.env` (non versionné) :

```env
VITE_USE_MOCKS=false
VITE_API_BASE_URL=http://localhost:8000
VITE_DEMO_MODE=true
```

Puis lancer le backend (`cd backend && python manage.py runserver 0.0.0.0:8000`, voir le [README racine](../README.md))
et `npm run dev`. Comptes de démo : `gmbuyi` / `RawSecure#2026` (client), `admin` / `Admin#2026` (administrateur).
Le backend implémente le contrat [docs/API_CONTRACT_FRONTEND.md](docs/API_CONTRACT_FRONTEND.md) dans `backend/apps/web_api`.
