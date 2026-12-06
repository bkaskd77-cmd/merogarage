/**
 * Foundations Part 4: vehicle owners and the consent ledger (spec: docs/specs/foundations.md, Part 4).
 * The database decides (claim_vehicle, grant_history_share, vehicle_history); these mirror its rules for the app.
 */

/** Why an owner shares a vehicle's history. MUST match owner_consents.purpose in SQL. */
export const CONSENT_PURPOSES = ["service", "sale", "loan", "insurance", "other"] as const;
export type ConsentPurpose = (typeof CONSENT_PURPOSES)[number];

/** A history share ends by itself (owner decision 6 Dec 2026); the owner can renew or withdraw it. */
export const DEFAULT_SHARE_DAYS = 90;
export const MAX_SHARE_DAYS = 365;

/** Adding a vehicle by plate: wrong tries allowed per day (guards recycled phone numbers). */
export const MAX_CLAIM_TRIES_PER_DAY = 10;
export const CLAIM_RESULTS = ["claimed", "already", "no_match", "too_many"] as const;
export type ClaimResult = (typeof CLAIM_RESULTS)[number];

export type ConsentState = "active" | "expired" | "withdrawn";

/** Withdrawn wins; then expired; reminder consents have no end date. */
export function consentState(c: { withdrawn_at: string | null; expires_at: string | null }, now: Date = new Date()): ConsentState {
  if (c.withdrawn_at) return "withdrawn";
  if (c.expires_at && Date.parse(c.expires_at) <= now.getTime()) return "expired";
  return "active";
}

/** Whole days left (rounded up), 0 when ended. */
export function daysLeft(expiresAt: string | null, now: Date = new Date()): number | null {
  if (!expiresAt) return null;
  const ms = Date.parse(expiresAt) - now.getTime();
  return ms <= 0 ? 0 : Math.ceil(ms / 86_400_000);
}

export const isValidShareDays = (d: number) => Number.isInteger(d) && d >= 1 && d <= MAX_SHARE_DAYS;
