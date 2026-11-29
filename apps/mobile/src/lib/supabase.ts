import { createClient } from "@supabase/supabase-js";
import { AppState, Platform } from "react-native";
import { EncryptedStorage } from "./secure-storage";

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

export const isConfigured = Boolean(url && key && !url.includes("YOUR-PROJECT"));

/** Is the server reachable? A tiny public health check (no login involved), 5 s max. */
export async function serverReachable(): Promise<boolean> {
  if (!url || !key) return false;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 5_000);
  try {
    const res = await fetch(`${url}/auth/v1/health`, { headers: { apikey: key }, signal: ctrl.signal });
    return res.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Requests give up after 12 s so a dead connection falls back to the saved copy quickly.
 * Photo uploads/downloads (storage) are left alone: they can be slow on 2G/3G.
 */
const TIMEOUT_MS = 12_000;
const fetchWithTimeout: typeof fetch = (input, init) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  if (url.includes("/storage/v1/")) return fetch(input, init);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  const outer = init?.signal;
  if (outer) {
    if (outer.aborted) ctrl.abort();
    else outer.addEventListener("abort", () => ctrl.abort());
  }
  return fetch(input, { ...init, signal: ctrl.signal }).finally(() => clearTimeout(timer));
};

/** Single Supabase client. Only the public (publishable) key is ever used in the app. */
export const supabase = createClient(url ?? "http://localhost", key ?? "missing", {
  auth: {
    storage: Platform.OS === "web" ? undefined : new EncryptedStorage(),
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
  global: { fetch: fetchWithTimeout },
});

// Refresh tokens only while the app is in the foreground.
AppState.addEventListener("change", (state) => {
  if (state === "active") supabase.auth.startAutoRefresh();
  else supabase.auth.stopAutoRefresh();
});
