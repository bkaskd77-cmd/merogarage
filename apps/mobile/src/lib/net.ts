import { useSyncExternalStore } from "react";
import { cacheGet, cacheSet } from "./cache";
import { isNetworkError } from "./offline-core";

/** Online/offline as the app last saw it (from real requests, no extra library). */
export type NetState = { offline: boolean; savedAt: number | null };

let state: NetState = { offline: false, savedAt: null };
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function markOnline() {
  if (!state.offline) return;
  state = { offline: false, savedAt: null };
  emit();
}

/** savedAt: when the data now on screen was saved (the oldest one shown wins). */
export function markOffline(savedAt: number | null) {
  const next = state.offline && state.savedAt !== null && savedAt !== null ? Math.min(state.savedAt, savedAt) : (savedAt ?? state.savedAt);
  if (state.offline && next === state.savedAt) return;
  state = { offline: true, savedAt: next };
  emit();
}

export const isOffline = () => state.offline;

export function useNet(): NetState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
  );
}

/**
 * Read through the saved copy: fresh from the server when online (and saved), the saved copy when there is
 * no internet. Real server refusals (permissions, not found) are never hidden behind old data.
 * `toStore` can drop short-lived values (e.g. signed photo links) before saving.
 */
export async function cached<T>(key: string, load: () => Promise<T>, toStore: (v: T) => unknown = (v) => v): Promise<T> {
  // Already offline: show the saved copy at once (no waiting on a dead connection) and refresh behind it.
  if (state.offline) {
    const hit = await cacheGet<T>(key);
    if (hit) {
      markOffline(hit.savedAt);
      void load()
        .then((value) => {
          markOnline();
          void cacheSet(key, toStore(value));
        })
        .catch(() => undefined);
      return hit.value;
    }
  }
  try {
    const value = await load();
    markOnline();
    void cacheSet(key, toStore(value));
    return value;
  } catch (e) {
    if (!isNetworkError(e)) throw e;
    const hit = await cacheGet<T>(key);
    markOffline(hit?.savedAt ?? null);
    if (hit) return hit.value;
    throw e;
  }
}

/** The saved copy only (for showing something at once while the fresh data loads). */
export async function peek<T>(key: string): Promise<T | null> {
  return (await cacheGet<T>(key))?.value ?? null;
}
