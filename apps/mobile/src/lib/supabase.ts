import { createClient } from "@supabase/supabase-js";
import { AppState, Platform } from "react-native";
import { EncryptedStorage } from "./secure-storage";

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

export const isConfigured = Boolean(url && key && !url.includes("YOUR-PROJECT"));

/** Single Supabase client. Only the public (publishable) key is ever used in the app. */
export const supabase = createClient(url ?? "http://localhost", key ?? "missing", {
  auth: {
    storage: Platform.OS === "web" ? undefined : new EncryptedStorage(),
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});

// Refresh tokens only while the app is in the foreground.
AppState.addEventListener("change", (state) => {
  if (state === "active") supabase.auth.startAutoRefresh();
  else supabase.auth.stopAutoRefresh();
});
