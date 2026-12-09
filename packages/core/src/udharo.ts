import { BS_MAX_YEAR, bsDaysInMonth, bsToAd, nepalDateBs } from "./bs";
import { fiscalYearOf, fiscalYearStart } from "./documents";

/**
 * Udharo the customer confirms, udharo ageing and report periods (Garage depth, Part A).
 * Values MUST match supabase/migrations/20261206000026_udharo_confirm_reports.sql (checked by a test).
 */

/** The customer picks one of these when confirming: "I will pay within N days". */
export const PAY_BY_DAYS = [7, 15, 30] as const;
export type PayByDays = (typeof PAY_BY_DAYS)[number];
export const isPayByDays = (n: number): n is PayByDays => (PAY_BY_DAYS as readonly number[]).includes(n);

/**
 * Since 9 Dec 2026 the garage owner sets the choices (…_udharo_days_delivered_note.sql): 1 to 3 choices of 1–90 days,
 * default PAY_BY_DAYS. The database refuses a day count the garage did not offer.
 */
export const UDHARO_DAYS_MIN = 1;
export const UDHARO_DAYS_MAX = 90;
export const UDHARO_CHOICES_MAX = 3;
export const isUdharoDays = (n: unknown): n is number =>
  typeof n === "number" && Number.isInteger(n) && n >= UDHARO_DAYS_MIN && n <= UDHARO_DAYS_MAX;

/** The owner's choices, sorted and without repeats; null if any is out of range or there are none / too many. */
export function cleanUdharoDays(days: readonly number[]): number[] | null {
  if (!days.every(isUdharoDays)) return null;
  const out = [...new Set(days)].sort((a, b) => a - b);
  return out.length >= 1 && out.length <= UDHARO_CHOICES_MAX ? out : null;
}

/** New confirmations per job per Nepal day (the link can't be spammed). */
export const MAX_CONFIRMS_PER_JOB_PER_DAY = 5;
export const CONFIRM_RESULTS = ["confirmed", "already", "changed", "not_due", "too_many"] as const;
export type ConfirmResult = (typeof CONFIRM_RESULTS)[number];

export const AGE_BUCKETS = ["0_30", "31_60", "61_90", "90_plus"] as const;
export type AgeBucket = (typeof AGE_BUCKETS)[number];

const NPT_OFFSET_MS = (5 * 60 + 45) * 60 * 1000; // Nepal: UTC+5:45, no daylight saving
const DAY_MS = 86_400_000;
const nepalDay = (ms: number) => Math.floor((ms + NPT_OFFSET_MS) / DAY_MS);

/** Nepal calendar days from delivery to today (0 = delivered today). Same as the database's age. */
export function udharoAgeDays(deliveredAt: string, now: Date = new Date()): number {
  return Math.max(0, nepalDay(now.getTime()) - nepalDay(Date.parse(deliveredAt)));
}

export function ageBucket(days: number): AgeBucket {
  if (days <= 30) return "0_30";
  if (days <= 60) return "31_60";
  if (days <= 90) return "61_90";
  return "90_plus";
}

export type BalanceConfirmation = { amount_paisa: number; pay_by: string; confirmed_at: string; document_id: string | null };

/** A confirmation counts while it is for the job's current receipt and the balance is at most the confirmed amount. */
export function confirmationCovers(
  c: Pick<BalanceConfirmation, "amount_paisa" | "document_id"> | null,
  balancePaisa: number,
  receiptDocId: string | null,
): boolean {
  return !!c && balancePaisa > 0 && c.document_id === receiptDocId && balancePaisa <= c.amount_paisa;
}

/** The pay-by date ("YYYY-MM-DD", Nepal) has passed once Nepal's today is later. */
export function payByPassed(payBy: string, now: Date = new Date()): boolean {
  return new Date(nepalDay(now.getTime()) * DAY_MS).toISOString().slice(0, 10) > payBy;
}

// ---------------------------------------------------------------- report periods
/** Nepal calendar dates as AD "YYYY-MM-DD", both days included. */
export type DateRange = { from: string; to: string };
export const MAX_REPORT_DAYS = 366;

const iso = (d: Date) => d.toISOString().slice(0, 10);

export const rangeDays = (r: DateRange) => Math.round((Date.parse(r.to) - Date.parse(r.from)) / DAY_MS) + 1;

/** One BS month, first to last day. Throws outside the calendar. */
export function bsMonthRange(year: number, month: number): DateRange {
  return { from: iso(bsToAd(year, month, 1)), to: iso(bsToAd(year, month, bsDaysInMonth(year, month))) };
}

/** Fiscal year `fy` (2083 = 2083/84): 1 Shrawan to the last day of Asar the next BS year. */
export function fiscalYearRange(fy: number): DateRange {
  if (fy >= BS_MAX_YEAR) throw new Error("bs date out of range");
  return { from: fiscalYearStart(fy), to: iso(bsToAd(fy + 1, 3, bsDaysInMonth(fy + 1, 3))) };
}

/** What a report covers: one BS month, or one fiscal year (2083 = 2083/84, from 1 Shrawan). */
export type ReportPeriod = { kind: "month"; year: number; month: number } | { kind: "fy"; fy: number };

/** The period that contains `now` (Nepal time): this BS month, or this fiscal year. */
export function currentPeriod(kind: ReportPeriod["kind"], now: Date = new Date()): ReportPeriod {
  const bs = nepalDateBs(now);
  const fy = fiscalYearOf(now);
  if (!bs || fy == null) throw new Error("bs date out of range");
  return kind === "month" ? { kind, year: bs.year, month: bs.month } : { kind, fy };
}

/** Nepal dates the period covers (both days included). Throws outside the calendar. */
export function periodRange(p: ReportPeriod): DateRange {
  return p.kind === "month" ? bsMonthRange(p.year, p.month) : fiscalYearRange(p.fy);
}

const periodIndex = (p: ReportPeriod) => (p.kind === "month" ? p.year * 12 + (p.month - 1) : p.fy);

/** One period earlier (-1) or later (+1). Null outside the calendar, or later than the period of `now`. */
export function shiftPeriod(p: ReportPeriod, delta: number, now: Date = new Date()): ReportPeriod | null {
  const i = periodIndex(p) + delta;
  const next: ReportPeriod = p.kind === "month" ? { kind: "month", year: Math.floor(i / 12), month: (i % 12) + 1 } : { kind: "fy", fy: i };
  if (i > periodIndex(currentPeriod(p.kind, now))) return null;
  try {
    periodRange(next);
    fiscalYearStart(next.kind === "fy" ? next.fy : next.year); // the calendar must cover the start too
  } catch {
    return null;
  }
  return next;
}
