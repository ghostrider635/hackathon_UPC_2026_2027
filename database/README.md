# Base de données

- **Source de vérité** : les migrations Django (`backend/apps/*/migrations`). On déploie avec `python manage.py migrate`.
- **`schema.sql`** : DDL PostgreSQL **généré** pour la relecture et le partage (`python tools/export_schema.py`).
  Version MySQL : `python tools/export_schema.py --vendor mysql` (nécessite `mysqlclient`).
- **Données de démo** : `python manage.py seed_demo`. La commande est idempotente et produit des mots de passe hachés en PBKDF2.
  On ne fournit pas de `seed.sql` brut, car il contiendrait des hash de mots de passe figés.

## Garanties d'intégrité

| Garantie | Mécanisme |
|---|---|
| Montants exacts | `NUMERIC(18,2)` partout, parseur JSON `Decimal` |
| Solde jamais négatif | `CHECK (balance >= 0)` |
| Montant de transaction strictement positif | `CHECK (amount > 0)` |
| Pas de virement vers soi-même | `CHECK (source_account_id <> destination_account_id)` |
| Idempotence des virements | `UNIQUE (initiated_by_id, idempotency_key)` |
| Idempotence des actions IA | `UNIQUE (action_id)` |
| Statuts valides | `CHECK (status IN (...))` sur comptes, sessions, transactions, incidents, vérifications, actions |
| Partie double | `ledger_entries` : une écriture DEBIT et une écriture CREDIT par transaction (`UNIQUE (transaction_id, direction)`) |
| Pas de *race condition* | `SELECT … FOR UPDATE` sur la transaction et les deux comptes, verrouillés dans un ordre déterministe |
| Audit immuable | `audit_logs` chaîné par SHA-256 + triggers qui interdisent UPDATE/DELETE (PostgreSQL/MySQL) |

## PostgreSQL : création rapide

```sql
CREATE USER syanbank WITH PASSWORD 'change-me';
CREATE DATABASE syanbank OWNER syanbank;
```
