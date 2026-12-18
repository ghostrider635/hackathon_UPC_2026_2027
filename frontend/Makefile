# ============================================================================
#  RAWSECURE — Frontend : automatisation des commandes
#  Usage : make <cible>        (make ou make help pour la liste)
#  Sous Windows : à lancer depuis Git Bash.
# ============================================================================

SHELL := bash
.SHELLFLAGS := -eu -o pipefail -c
.DEFAULT_GOAL := help
.ONESHELL:

# Node portable (facultatif) : ajouté au PATH s'il existe. Surchargeable : make dev NODE_DIR=/chemin/node
NODE_DIR ?= $(HOME)/tools/node
RUN := export PATH="$(NODE_DIR):$$PATH";

# Version de npm-check-updates utilisée pour les mises à jour (épinglée).
NCU := npx --yes npm-check-updates@17.1.11

# Port du serveur de développement
PORT ?= 5173

# Écrit CLE=VALEUR dans .env (remplace la ligne si elle existe, sinon l'ajoute).
define set_env
	if grep -q '^$(1)=' .env; then sed -i 's#^$(1)=.*#$(1)=$(2)#' .env; else echo '$(1)=$(2)' >> .env; fi
endef

.PHONY: help doctor env install dev dev-lan preview build typecheck lint lint-fix format format-check \
        test test-watch check ci mocks real demo-on demo-off outdated update update-patch update-major \
        audit audit-fix clean clean-all reinstall

## —— Aide ————————————————————————————————————————————————————————————
help: ## Affiche cette aide
	@echo "RAWSECURE — commandes disponibles :"
	@grep -hE '^[a-zA-Z_-]+:.*?## ' $(MAKEFILE_LIST) | awk 'BEGIN {FS = ":.*?## "}; {printf "  \033[33m%-14s\033[0m %s\n", $$1, $$2}'
	@echo ""
	@echo "Exemples : make install · make dev · make check · make real API=http://192.168.10.1:8000"

doctor: ## Vérifie l'environnement (Node, npm, .env, mode)
	@$(RUN)
	command -v node >/dev/null || { echo "✗ Node.js introuvable (installez Node ≥ 20 ou indiquez NODE_DIR=...)"; exit 1; }
	echo "✓ Node $$(node --version) · npm $$(npm --version)"
	major=$$(node -p 'process.versions.node.split(".")[0]'); [ "$$major" -ge 20 ] || { echo "✗ Node ≥ 20 requis"; exit 1; }
	[ -d node_modules ] && echo "✓ Dépendances installées" || echo "✗ Dépendances absentes : make install"
	if [ -f .env ]; then
	  echo "✓ .env présent :"; grep -E '^VITE_' .env | sed 's/^/    /'
	else
	  echo "✗ .env absent : make env"
	fi

## —— Installation ———————————————————————————————————————————————————
env: ## Crée .env à partir de .env.example (sans écraser l'existant)
	@if [ -f .env ]; then echo ".env existe déjà (inchangé)"; else cp .env.example .env && echo "✓ .env créé depuis .env.example"; fi

install: env ## Installe les dépendances exactes du package-lock (npm ci)
	@$(RUN) npm ci --no-audit --no-fund

reinstall: clean-all install ## Réinstalle tout depuis zéro

## —— Développement ——————————————————————————————————————————————————
dev: env ## Lance le serveur de développement (http://localhost:5173)
	@$(RUN) npx vite --port $(PORT)

dev-lan: env ## Lance le serveur accessible depuis le réseau local (téléphone, autre PC)
	@echo "Adresses réseau :"; (ipconfig 2>/dev/null | grep -E 'IPv4' || hostname -I 2>/dev/null || true) | sed 's/^/  /'
	$(RUN) npx vite --host --port $(PORT)

preview: build ## Construit puis sert la version de production (http://localhost:4173)
	@$(RUN) npx vite preview --port 4173

## —— Qualité ————————————————————————————————————————————————————————
typecheck: ## Vérifie les types TypeScript
	@$(RUN) npx tsc --noEmit

lint: ## ESLint (zéro avertissement, frontières entre couches)
	@$(RUN) npx eslint . --max-warnings=0

lint-fix: ## ESLint avec corrections automatiques
	@$(RUN) npx eslint . --fix

format: ## Formate le code avec Prettier
	@$(RUN) npx prettier --write "src/**/*.{ts,tsx,css}"

format-check: ## Vérifie le formatage sans modifier
	@$(RUN) npx prettier --check "src/**/*.{ts,tsx,css}"

test: ## Lance les tests (Vitest + Testing Library)
	@$(RUN) npx vitest run

test-watch: ## Tests en mode surveillance
	@$(RUN) npx vitest

build: ## Build de production dans dist/
	@$(RUN) npm run build

check: ## Contrôle complet : types + lint + tests + build (à lancer avant chaque push)
	@$(MAKE) --no-print-directory typecheck
	$(MAKE) --no-print-directory lint
	$(MAKE) --no-print-directory test
	$(MAKE) --no-print-directory build
	echo "✓ Tout est vert"

ci: install check ## Installation propre puis contrôle complet (intégration continue)

## —— Configuration ——————————————————————————————————————————————————
mocks: env ## Bascule sur le backend simulé (aucun serveur requis)
	@$(call set_env,VITE_USE_MOCKS,true)
	echo "✓ Mode backend simulé. Relancez : make dev"

real: env ## Bascule sur le vrai backend : make real API=http://192.168.10.1:8000
	@[ -n "$(API)" ] || { echo "✗ Indiquez l'URL du backend : make real API=http://IP:8000"; exit 1; }
	case "$(API)" in http://*|https://*) ;; *) echo "✗ URL invalide : $(API)"; exit 1;; esac
	$(call set_env,VITE_USE_MOCKS,false)
	$(call set_env,VITE_API_BASE_URL,$(API))
	echo "✓ Backend réel : $(API). Relancez : make dev"

demo-on: env ## Affiche le panneau des scénarios de démonstration
	@$(call set_env,VITE_DEMO_MODE,true)
	echo "✓ Panneau démo activé"

demo-off: env ## Masque le panneau de démonstration
	@$(call set_env,VITE_DEMO_MODE,false)
	echo "✓ Panneau démo masqué"

## —— Mises à jour ————————————————————————————————————————————————————
outdated: ## Liste les dépendances qui ont une version plus récente
	@$(RUN) npm outdated || true

update-patch: ## Met à jour les correctifs (x.y.Z), puis contrôle complet
	@$(RUN) $(NCU) -u --target patch
	npm install --no-audit --no-fund
	$(MAKE) --no-print-directory check

update: ## Met à jour les versions mineures (x.Y.z), puis contrôle complet
	@$(RUN) $(NCU) -u --target minor
	npm install --no-audit --no-fund
	$(MAKE) --no-print-directory check

update-major: ## Affiche les mises à jour majeures (à appliquer une par une, à la main)
	@$(RUN) $(NCU) --target latest

audit: ## Audit de sécurité des dépendances de production
	@$(RUN) npm audit --omit=dev

audit-fix: ## Corrige les vulnérabilités sans changement majeur, puis contrôle complet
	@$(RUN) npm audit fix --omit=dev
	$(MAKE) --no-print-directory check

## —— Nettoyage ——————————————————————————————————————————————————————
clean: ## Supprime le build et les caches (dist, coverage, cache Vite)
	@rm -rf dist coverage node_modules/.vite node_modules/.vitest
	echo "✓ Nettoyé"

clean-all: clean ## Supprime aussi node_modules
	@rm -rf node_modules
	echo "✓ node_modules supprimé"
