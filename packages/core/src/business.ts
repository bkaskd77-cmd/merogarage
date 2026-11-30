import { z } from "zod";
import { toAsciiDigits } from "./digits";

/**
 * Business types and verification (Foundations F1, docs/specs/foundations.md).
 * Must match the database (…_business_types.sql). The database is the gatekeeper; this is for the app.
 */

/** What a business does. One business can switch on several; each adds its own tabs, data is never copied. */
export const BUSINESS_TYPES = ["garage", "dealer_service", "used_dealer", "parts_seller", "fleet"] as const;
export type BusinessType = (typeof BUSINESS_TYPES)[number];

/** Switched on by the owner at once. A dealer service centre needs our check of the brand authorisation first. */
export const SELF_SERVE_TYPES: readonly BusinessType[] = ["garage", "used_dealer", "parts_seller", "fleet"];
export const needsCheckToEnable = (t: BusinessType) => !SELF_SERVE_TYPES.includes(t);

export type TypeStatus = "active" | "requested" | "suspended";

/** Being visible to OTHER businesses needs our team's check. A business always works for itself. */
export const VERIFICATION_STATUSES = ["unverified", "pending", "verified", "rejected", "suspended"] as const;
export type VerificationStatus = (typeof VERIFICATION_STATUSES)[number];

export const canRequestVerification = (s: VerificationStatus) => s === "unverified" || s === "rejected";
export const isVisibleToOthers = (s: VerificationStatus) => s === "verified";

/** Nepali PAN: 9 digits (Devanagari digits and spaces accepted). */
export const panSchema = z
  .string()
  .transform((v) => toAsciiDigits(v).replace(/[\s-]/g, ""))
  .refine((v) => /^\d{9}$/.test(v), "business.pan");

/** Types that are active for this business, in a stable order (drives which tabs exist). */
export function activeTypes(rows: ReadonlyArray<{ type: BusinessType; status: TypeStatus }>): BusinessType[] {
  const on = new Set(rows.filter((r) => r.status === "active").map((r) => r.type));
  return BUSINESS_TYPES.filter((t) => on.has(t));
}
