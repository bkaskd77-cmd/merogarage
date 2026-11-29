import { toAsciiDigits } from "@garage/core";

/** Pure helpers for offline mode (no React Native imports, so they can be unit tested). */

/** Did this fail because there is no (working) internet, rather than a real server refusal? */
export function isNetworkError(e: unknown): boolean {
  if (!e || typeof e !== "object") return false;
  const x = e as { name?: string; message?: string };
  if (x.name === "AbortError" || x.name === "TimeoutError" || x.name === "AuthRetryableFetchError") return true;
  const msg = (x.message ?? "").toLowerCase();
  return ["network request failed", "failed to fetch", "fetch failed", "network error", "aborted", "timed out", "timeout"].some((k) => msg.includes(k));
}

type SearchableVehicle = { identifier_key: string; customer_name: string; customer_phone: string };

/** Offline search over the vehicles saved on the phone: plate, customer name or phone digits. */
export function filterVehicles<T extends SearchableVehicle>(rows: readonly T[], q: string): T[] {
  const text = toAsciiDigits(q).trim().toLowerCase();
  if (!text) return [...rows];
  const plain = text.replace(/[^a-z0-9]/g, "");
  const digits = text.replace(/\D/g, "");
  return rows.filter(
    (r) =>
      (plain.length > 0 && r.identifier_key.toLowerCase().replace(/[^a-z0-9]/g, "").includes(plain)) ||
      r.customer_name.toLowerCase().includes(text) ||
      (digits.length >= 3 && r.customer_phone.includes(digits)),
  );
}

/** Keep the newest `max` keys (by saved time); returns the keys to delete. */
export function keysToPrune(rows: ReadonlyArray<{ key: string; savedAt: number }>, max: number, now: number, maxAgeMs: number): string[] {
  const sorted = [...rows].sort((a, b) => b.savedAt - a.savedAt);
  return sorted.filter((r, i) => i >= max || now - r.savedAt > maxAgeMs).map((r) => r.key);
}
