import NetInfo from "@react-native-community/netinfo";
import { useSyncExternalStore } from "react";
import { cacheGet, cacheSet } from "./cache";
import { isNetworkError } from "./offline-core";
import "./supabase"; // sets up the connection check (NetInfo.configure) first

/** Online/offline: from the phone (NetInfo) and from real requests that failed. */
export type NetState = { offline: boolean; savedAt: number | null };

let state: NetState = { offline: false, savedAt: null };
let reconnects = 0;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

const onlineListeners = new Set<() => void>();
/** Run when the internet comes back (e.g. send the waiting changes). */
export function onOnline(cb: () => void) {
  onlineListeners.add(cb);
}

export function markOnline() {
  stopProbe();
  if (!state.offline) return;
  state = { offline: false, savedAt: null };
  reconnects++;
  emit();
  onlineListeners.forEach((cb) => cb());
}

/**
 * While offline the app does not call the server at all (a stale login would make each call retry for up
 * to 30 s). Instead one tiny check every 10 s notices when the internet is back.
 */
let probe: ReturnType<typeof setInterval> | null = null;
function startProbe() {
  if (probe) return;
  probe = setInterval(() => {
    void NetInfo.refresh().then((s) => s.isConnected && s.isInternetReachable === true && markOnline());
  }, 10_000);
}
function stopProbe() {
  if (probe) clearInterval(probe);
  probe = null;
}

/** The error used when the app is offline and nothing is saved for this screen. */
const offlineError = () => Object.assign(new Error("Network request failed (offline)"), { name: "OfflineError" });

/** savedAt: when the data now on screen was saved (the oldest one shown wins). */
export function markOffline(savedAt: number | null) {
  const next = state.offline && state.savedAt !== null && savedAt !== null ? Math.min(state.savedAt, savedAt) : (savedAt ?? state.savedAt);
  startProbe();
  if (state.offline && next === state.savedAt) return;
  state = { offline: true, savedAt: next };
  emit();
}

export const isOffline = () => state.offline;

/** A number that changes each time the internet comes back (put it in a screen's reload dependencies). */
export function useOnlineAgain(): number {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => reconnects,
  );
}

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
  // Already offline: saved copy at once, or "no internet" at once. No server calls until the check sees it back.
  if (state.offline) {
    const hit = await cacheGet<T>(key);
    if (!hit) throw offlineError();
    markOffline(hit.savedAt);
    return hit.value;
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

// Airplane mode / no signal → offline at once, before any request has to fail; back → online.
NetInfo.addEventListener((s) => {
  if (s.isConnected === false || s.isInternetReachable === false) markOffline(null);
  else if (s.isConnected && s.isInternetReachable === true) markOnline();
});
