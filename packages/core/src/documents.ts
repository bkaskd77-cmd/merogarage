import { z } from "zod";
import { BS_MAX_YEAR, BS_MIN_YEAR, bsToAd, nepalDateBs } from "./bs";
import { toNepaliDigits } from "./digits";

/**
 * Foundations Part 3: locked documents (spec: docs/specs/foundations.md, Part 3).
 * An issued document is a frozen copy with a number per business, kind and Nepali fiscal year. It is never
 * edited or deleted; a mistake is cancelled with a reason. Built to IRD's billing rules, but the wording stays
 * "Estimate" / "Receipt" (never "Tax Invoice", rule 5). The database does the numbering (private.fiscal_year).
 */

export const DOC_KINDS = ["estimate", "receipt"] as const;
export type DocKind = (typeof DOC_KINDS)[number];
export const DOC_STATUSES = ["issued", "cancelled"] as const;
export type DocStatus = (typeof DOC_STATUSES)[number];

/** Short prefix printed before the number (R-12 is today's receipt style). */
export const DOC_PREFIX: Record<DocKind, string> = { estimate: "E", receipt: "R" };

/** Nepal's fiscal year starts on 1 Shrawan (BS month 4). The BS year it starts in: 2083 = FY 2083/84. */
export function fiscalYearOf(isoOrDate: string | Date): number | null {
  const bs = nepalDateBs(isoOrDate);
  if (!bs) return null;
  return bs.month >= 4 ? bs.year : bs.year - 1;
}

/** 1 Shrawan of BS year `fy` as AD "YYYY-MM-DD". MUST match private.fiscal_years (checked by a test). */
export function fiscalYearStart(fy: number): string {
  return bsToAd(fy, 4, 1).toISOString().slice(0, 10);
}

/** The fiscal years the calendar covers (first: Shrawan 2075, last: Shrawan 2090). */
export const FISCAL_YEARS: readonly number[] = Array.from({ length: BS_MAX_YEAR - BS_MIN_YEAR + 1 }, (_, i) => BS_MIN_YEAR + i);

export function fiscalYearLabel(fy: number, lang: "ne" | "en" = "en"): string {
  const s = `${fy}/${String((fy + 1) % 100).padStart(2, "0")}`;
  return lang === "ne" ? toNepaliDigits(s) : s;
}

/** "R-12 · 2083/84" */
export function docNumberLabel(kind: DocKind, fy: number, n: number, lang: "ne" | "en" = "en"): string {
  const num = lang === "ne" ? toNepaliDigits(String(n)) : String(n);
  return `${DOC_PREFIX[kind]}-${num} · ${fiscalYearLabel(fy, lang)}`;
}

/** Why a document was cancelled: always written down (IRD rule), 3–200 characters. */
export const cancelReasonSchema = z.string().trim().min(3, "doc.reason").max(200, "doc.reason");

/** What a frozen document holds (built by the database at issue time; read for the PDF). */
export type DocSnapshot = {
  v: 1;
  garage: { name: string; phone: string; address: string | null; pan: string | null; vat_registered: boolean };
  customer: { name: string; phone: string } | null;
  vehicle: { plate: string; make: string | null; model: string | null } | null;
  job: { number: number; complaint: string; odometer_km: number | null };
  lines: Array<{ kind: string; description: string; qty: number; unit_price_paisa: number; line_total_paisa: number; part_source: string | null }>;
  subtotal_paisa: number;
  discount_paisa: number;
  total_paisa: number;
  estimate_version: number;
};
