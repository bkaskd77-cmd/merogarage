import { toNepaliDigits } from "./digits";

/**
 * Bikram Sambat (Nepali calendar) ↔ AD. Store UTC; show BS (rule 3).
 *
 * Month lengths: medic/bikram-sambat test-data/daysInMonth.json (2075–2090). For 2081–2084 they were
 * checked against the published calendar (nepalicalendar.rat32.com) in Nov 2026: 14 month starts plus
 * today's date all match (see test/bs.test.ts). Another open-source table (sushiljic) disagreed for
 * 2081–2083 and failed those checks. Extend the table before 2090 BS; re-check new years each Baisakh.
 */

export const BS_MIN_YEAR = 2075;
export const BS_MAX_YEAR = 2090;

// prettier-ignore
const MONTH_DAYS: ReadonlyArray<readonly number[]> = [
  [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30], // 2075
  [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 30], // 2076
  [31, 32, 31, 32, 31, 30, 30, 30, 29, 30, 29, 31], // 2077
  [31, 31, 31, 32, 31, 31, 30, 29, 30, 29, 30, 30], // 2078
  [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30], // 2079
  [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 30], // 2080
  [31, 32, 31, 32, 31, 30, 30, 30, 29, 30, 29, 31], // 2081
  [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30], // 2082
  [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30], // 2083
  [31, 31, 32, 31, 31, 30, 30, 30, 29, 30, 30, 30], // 2084
  [31, 32, 31, 32, 30, 31, 30, 30, 29, 30, 30, 30], // 2085
  [30, 32, 31, 32, 31, 30, 30, 30, 29, 30, 30, 30], // 2086
  [31, 31, 32, 31, 31, 31, 30, 30, 29, 30, 30, 30], // 2087
  [30, 31, 32, 32, 30, 31, 30, 30, 29, 30, 30, 30], // 2088
  [30, 32, 31, 32, 31, 30, 30, 30, 29, 30, 30, 30], // 2089
  [30, 32, 31, 32, 31, 30, 30, 30, 29, 30, 30, 30], // 2090
];

/** Verified anchor: 1 Baisakh 2081 = 13 April 2024. */
const ANCHOR_YEAR = 2081;
const ANCHOR_DAY = Date.UTC(2024, 3, 13) / 86_400_000;

const yearLength = (y: number) => MONTH_DAYS[y - BS_MIN_YEAR]!.reduce((a, b) => a + b, 0);

/** Day number (days since 1970-01-01 UTC) of 1 Baisakh of each supported year. */
const YEAR_START: ReadonlyArray<number> = (() => {
  const starts: number[] = [];
  let day = ANCHOR_DAY;
  for (let y = ANCHOR_YEAR - 1; y >= BS_MIN_YEAR; y--) day -= yearLength(y);
  for (let y = BS_MIN_YEAR; y <= BS_MAX_YEAR; y++) {
    starts.push(day);
    day += yearLength(y);
  }
  return starts;
})();

export type BsDate = { year: number; month: number; day: number };

export function bsDaysInMonth(year: number, month: number): number {
  const row = MONTH_DAYS[year - BS_MIN_YEAR];
  if (!row || month < 1 || month > 12) throw new Error("bs date out of range");
  return row[month - 1]!;
}

/** BS date → AD date at 00:00 UTC. Throws for impossible dates. */
export function bsToAd(year: number, month: number, day: number): Date {
  const len = bsDaysInMonth(year, month);
  if (!Number.isInteger(day) || day < 1 || day > len) throw new Error("bs date out of range");
  let n = YEAR_START[year - BS_MIN_YEAR]!;
  for (let m = 1; m < month; m++) n += bsDaysInMonth(year, m);
  return new Date((n + day - 1) * 86_400_000);
}

/** AD calendar date ("2026-11-29" or a Date, read as a UTC date) → BS. Null outside 2075–2090 BS. */
export function adToBs(date: string | Date): BsDate | null {
  const d = typeof date === "string" ? new Date(`${date.slice(0, 10)}T00:00:00Z`) : date;
  const n = Math.floor(d.getTime() / 86_400_000);
  if (!Number.isFinite(n)) return null;
  for (let i = YEAR_START.length - 1; i >= 0; i--) {
    if (n < YEAR_START[i]!) continue;
    const year = BS_MIN_YEAR + i;
    let rest = n - YEAR_START[i]!;
    if (rest >= yearLength(year)) return null;
    for (let month = 1; month <= 12; month++) {
      const len = bsDaysInMonth(year, month);
      if (rest < len) return { year, month, day: rest + 1 };
      rest -= len;
    }
  }
  return null;
}

const NPT_OFFSET_MS = (5 * 60 + 45) * 60 * 1000; // Nepal: UTC+5:45, no daylight saving

/** First day of the BS month that contains this AD date, as AD "YYYY-MM-DD" (for "this month" totals). */
export function bsMonthStartAd(isoDate: string): string | null {
  const bs = adToBs(isoDate);
  return bs ? bsToAd(bs.year, bs.month, 1).toISOString().slice(0, 10) : null;
}

/** A stored UTC timestamp → the BS date in Nepal. */
export function nepalDateBs(isoOrDate: string | Date): BsDate | null {
  const ms = (typeof isoOrDate === "string" ? Date.parse(isoOrDate) : isoOrDate.getTime()) + NPT_OFFSET_MS;
  return adToBs(new Date(Math.floor(ms / 86_400_000) * 86_400_000));
}

export const BS_MONTHS_NE = ["बैशाख", "जेठ", "असार", "साउन", "भदौ", "असोज", "कात्तिक", "मंसिर", "पुस", "माघ", "फागुन", "चैत"] as const;
export const BS_MONTHS_EN = ["Baisakh", "Jestha", "Asar", "Shrawan", "Bhadra", "Ashwin", "Kartik", "Mangsir", "Poush", "Magh", "Falgun", "Chaitra"] as const;

/** "२०८३ मंसिर १३" / "13 Mangsir 2083". */
export function formatBs(bs: BsDate, lang: "ne" | "en"): string {
  if (lang === "ne") return `${toNepaliDigits(String(bs.year))} ${BS_MONTHS_NE[bs.month - 1]} ${toNepaliDigits(String(bs.day))}`;
  return `${bs.day} ${BS_MONTHS_EN[bs.month - 1]} ${bs.year}`;
}
