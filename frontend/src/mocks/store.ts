import { createSeed } from './seed';
import type { MockDb } from './types';

const KEY = 'rawsecure.mockdb.v1';
let memory: MockDb | null = null;

function storage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** Relit l'état à chaque appel : deux onglets (client / admin) partagent la même banque simulée. */
export function loadDb(): MockDb {
  const raw = storage()?.getItem(KEY);
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as MockDb;
      if (parsed.version === 1) return parsed;
    } catch {
      /* état corrompu : on régénère */
    }
  }
  memory ??= createSeed();
  return structuredClone(memory);
}

export function saveDb(db: MockDb): void {
  memory = db;
  storage()?.setItem(KEY, JSON.stringify(db));
}

export function resetDb(): void {
  const fresh = createSeed();
  memory = fresh;
  storage()?.setItem(KEY, JSON.stringify(fresh));
}

/** Transaction atomique sur la base simulée. */
export function withDb<T>(fn: (db: MockDb) => T): T {
  const db = loadDb();
  const result = fn(db);
  saveDb(db);
  return result;
}

export function nextId(db: MockDb, prefix: string): string {
  db.seq += 1;
  return `${prefix}-${Date.now().toString(36).slice(-4).toUpperCase()}${String(db.seq).padStart(4, '0')}`;
}
