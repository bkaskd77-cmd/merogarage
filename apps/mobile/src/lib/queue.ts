import "react-native-get-random-values";
import { useSyncExternalStore } from "react";
import { cacheOwner, db, onCacheCleared } from "./cache";
import { uuidV4, type PayloadOf, type QueueItem, type QueueKind } from "./sync-core";

/**
 * Changes made offline, waiting to be sent in order (Step 6C). Kept in the phone's database so nothing is
 * lost if the app closes; a copy in memory makes the screens fast. Wiped with the rest at sign-out.
 */

let items: QueueItem[] = [];
let idmap: Record<string, string> = {};
let loadedFor: string | null = null;
let loading: Promise<void> | null = null;
let version = 0;
const listeners = new Set<() => void>();
const emit = () => {
  version++;
  listeners.forEach((l) => l());
};

onCacheCleared(() => {
  items = [];
  idmap = {};
  loadedFor = null;
  emit();
});

/** A new random id (jobs and lines get their id on the phone, so resending never duplicates). */
export const newId = () => uuidV4(crypto.getRandomValues(new Uint8Array(16)));

/** Load the waiting changes of the signed-in user (once). */
export function ensureQueue(): Promise<void> {
  const owner = cacheOwner();
  if (!owner) return Promise.resolve();
  if (loadedFor === owner) return Promise.resolve();
  loading ??= (async () => {
    try {
      const d = await db();
      const rows = await d.getAllAsync<{ seq: number; kind: QueueKind; payload: string; status: "pending" | "failed"; error: string | null; created_at: number }>(
        "SELECT seq, kind, payload, status, error, created_at FROM queue ORDER BY seq",
      );
      items = rows.map((r) => ({ seq: r.seq, kind: r.kind, payload: JSON.parse(r.payload), status: r.status, error: r.error, createdAt: r.created_at }) as QueueItem);
      const maps = await d.getAllAsync<{ local: string; server: string }>("SELECT local, server FROM idmap");
      idmap = Object.fromEntries(maps.map((m) => [m.local, m.server]));
      loadedFor = owner;
      emit();
    } catch {
      // the phone database is unavailable: nothing waiting
    } finally {
      loading = null;
    }
  })();
  return loading;
}

export const queueItems = (): readonly QueueItem[] => items;

/** Server id for an id made on the phone (vehicles added offline), else the id itself. */
export const mapped = (id: string) => idmap[id] ?? id;

export async function enqueue<K extends QueueKind>(kind: K, payload: PayloadOf<K>): Promise<void> {
  await ensureQueue();
  const d = await db();
  const createdAt = Date.now();
  const r = await d.runAsync("INSERT INTO queue (kind, payload, status, error, created_at) VALUES (?, ?, 'pending', NULL, ?)", kind, JSON.stringify(payload), createdAt);
  items = [...items, { seq: r.lastInsertRowId, kind, payload, status: "pending", error: null, createdAt } as QueueItem];
  emit();
}

export async function removeItems(seqs: readonly number[]) {
  if (seqs.length === 0) return;
  const d = await db();
  for (const s of seqs) await d.runAsync("DELETE FROM queue WHERE seq = ?", s);
  const drop = new Set(seqs);
  items = items.filter((i) => !drop.has(i.seq));
  emit();
}

export async function markFailed(seq: number, error: string) {
  const d = await db();
  await d.runAsync("UPDATE queue SET status = 'failed', error = ? WHERE seq = ?", error, seq);
  items = items.map((i) => (i.seq === seq ? { ...i, status: "failed", error } : i));
  emit();
}

/** Put all failed changes back in line (after fixing the cause). */
export async function retryFailed() {
  const d = await db();
  await d.runAsync("UPDATE queue SET status = 'pending', error = NULL WHERE status = 'failed'");
  items = items.map((i) => (i.status === "failed" ? { ...i, status: "pending", error: null } : i));
  emit();
}

export async function setIdMap(local: string, server: string) {
  const d = await db();
  await d.runAsync("INSERT OR REPLACE INTO idmap (local, server) VALUES (?, ?)", local, server);
  idmap = { ...idmap, [local]: server };
}

/** Waiting/failed counts and a version that changes on every change (screens reload on it). */
export function useQueue(): { pending: number; failed: number; version: number; items: readonly QueueItem[] } {
  const v = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => version,
  );
  return { pending: items.filter((i) => i.status === "pending").length, failed: items.filter((i) => i.status === "failed").length, version: v, items };
}
