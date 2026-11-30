import NetInfo from "@react-native-community/netinfo";
import { createClient } from "@supabase/supabase-js";
import { AppState, Platform } from "react-native";
import { EncryptedStorage } from "./secure-storage";

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

export const isConfigured = Boolean(url && key && !url.includes("YOUR-PROJECT"));

// The phone tells us at once when there is no connection (airplane mode, no signal). Whether the internet
// really works is checked against OUR server's public health page (never a third-party site): every 5 s
// while offline, every 60 s while online.
NetInfo.configure({
  reachabilityUrl: `${url ?? "http://localhost"}/auth/v1/health`,
  reachabilityHeaders: key ? { apikey: key } : {},
  reachabilityMethod: "GET", // our server answers HEAD with 405, which looked like "no internet"
  reachabilityTest: async (res) => res.status > 0 && res.status < 500, // any answer = the internet works
  reachabilityShortTimeout: 5_000,
  reachabilityLongTimeout: 60_000,
  reachabilityRequestTimeout: 5_000,
  useNativeReachability: false,
  shouldFetchWiFiSSID: false,
});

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
