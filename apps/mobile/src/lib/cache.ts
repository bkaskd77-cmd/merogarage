import * as SQLite from "expo-sqlite";
import type { Membership } from "../state/session";
import { keysToPrune } from "./offline-core";

/**
 * The phone's saved copy (Step 6B): last server answers, so the app opens at once and can be read offline.
 * App-private storage, one user at a time, wiped at sign-out. No secrets here (the login session stays in
 * secure storage). A cache failure never breaks the app: reads return null, writes are skipped.
 */

const MAX_ROWS = 600;
const MAX_AGE_MS = 30 * 86_400_000;

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;
let owner: string | null = null;
let writes = 0;
const clearedListeners = new Set<() => void>();
/** Run when the phone's copy is wiped (sign-out, another user): e.g. the waiting-changes list resets. */
export function onCacheCleared(cb: () => void) {
  clearedListeners.add(cb);
}
const WIPE = "DELETE FROM kv; DELETE FROM meta; DELETE FROM queue; DELETE FROM idmap;";
async function wipe(d: SQLite.SQLiteDatabase) {
  await d.execAsync(WIPE);
  clearedListeners.forEach((cb) => cb());
}

export function db(): Promise<SQLite.SQLiteDatabase> {
  dbPromise ??= SQLite.openDatabaseAsync("merogarage-cache.db").then(async (d) => {
    await d.execAsync(
      "PRAGMA journal_mode = WAL;" +
        "CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL, saved_at INTEGER NOT NULL);" +
        "CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);" +
        // Step 6C: changes made offline, waiting to be sent (in order), and phone id → server id
        "CREATE TABLE IF NOT EXISTS queue (seq INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL, payload TEXT NOT NULL, status TEXT NOT NULL, error TEXT, created_at INTEGER NOT NULL);" +
        "CREATE TABLE IF NOT EXISTS idmap (local TEXT PRIMARY KEY NOT NULL, server TEXT NOT NULL);",
    );
    return d;
  });
  return dbPromise;
}

/** The saved copy belongs to one user; if someone else signs in on this phone, it is wiped first. */
export async function setCacheOwner(userId: string): Promise<void> {
  try {
    const d = await db();
    const row = await d.getFirstAsync<{ value: string }>("SELECT value FROM meta WHERE key = 'owner'");
    if (row && row.value !== userId) await wipe(d);
    await d.runAsync("INSERT OR REPLACE INTO meta (key, value) VALUES ('owner', ?)", userId);
    owner = userId;
  } catch {
    owner = null;
  }
}

export const cacheOwner = () => owner;

export async function cacheGet<T>(key: string): Promise<{ value: T; savedAt: number } | null> {
  if (!owner) return null;
  try {
    const d = await db();
    const row = await d.getFirstAsync<{ value: string; saved_at: number }>("SELECT value, saved_at FROM kv WHERE key = ?", key);
    return row ? { value: JSON.parse(row.value) as T, savedAt: row.saved_at } : null;
  } catch {
    return null;
  }
}

export async function cacheSet(key: string, value: unknown): Promise<void> {
  if (!owner) return;
  try {
    const d = await db();
    await d.runAsync("INSERT OR REPLACE INTO kv (key, value, saved_at) VALUES (?, ?, ?)", key, JSON.stringify(value), Date.now());
    if (++writes % 25 === 0) await prune(d);
  } catch {
    // skip: the next successful load saves it again
  }
}

/** All saved values whose key starts with this prefix (e.g. every garage's saved vehicle list). */
export async function cacheValuesWithPrefix<T>(prefix: string): Promise<T[]> {
  if (!owner) return [];
  try {
    const d = await db();
    const rows = await d.getAllAsync<{ value: string }>("SELECT value FROM kv WHERE key LIKE ?", `${prefix}%`);
    return rows.map((r) => JSON.parse(r.value) as T);
  } catch {
    return [];
  }
}

/** Save only if nothing is saved under this key yet (never replaces fuller data). */
export async function cacheSetIfMissing(key: string, value: unknown): Promise<void> {
  if (!owner) return;
  try {
    const d = await db();
    await d.runAsync("INSERT OR IGNORE INTO kv (key, value, saved_at) VALUES (?, ?, ?)", key, JSON.stringify(value), Date.now());
  } catch {
    // skip
  }
}

async function prune(d: SQLite.SQLiteDatabase) {
  const rows = await d.getAllAsync<{ key: string; saved_at: number }>("SELECT key, saved_at FROM kv");
  const drop = keysToPrune(rows.map((r) => ({ key: r.key, savedAt: r.saved_at })), MAX_ROWS, Date.now(), MAX_AGE_MS);
  for (const k of drop) await d.runAsync("DELETE FROM kv WHERE key = ?", k);
}

/** Who was signed in and their garages, so the app can open offline. */
export type Identity = { userId: string; memberships: Membership[] };

export async function rememberIdentity(identity: Identity): Promise<void> {
  await setCacheOwner(identity.userId);
  try {
    const d = await db();
    await d.runAsync("INSERT OR REPLACE INTO meta (key, value) VALUES ('identity', ?)", JSON.stringify(identity));
  } catch {
    // offline start just won't be available
  }
}

export async function readIdentity(): Promise<Identity | null> {
  try {
    const d = await db();
    const row = await d.getFirstAsync<{ value: string }>("SELECT value FROM meta WHERE key = 'identity'");
    return row ? (JSON.parse(row.value) as Identity) : null;
  } catch {
    return null;
  }
}

/** Sign-out: nothing of this garage stays on the phone. */
export async function clearCache(): Promise<void> {
  owner = null;
  try {
    const d = await db();
    await wipe(d);
  } catch {
    // nothing to clear
  }
}
