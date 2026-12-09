import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  AGE_BUCKETS,
  ageBucket,
  bsDaysInMonth,
  bsMonthRange,
  CONFIRM_RESULTS,
  confirmationCovers,
  currentPeriod,
  fiscalYearRange,
  fiscalYearStart,
  isPayByDays,
  isUdharoDays,
  cleanUdharoDays,
  MAX_CONFIRMS_PER_JOB_PER_DAY,
  MAX_REPORT_DAYS,
  PAY_BY_DAYS,
  payByPassed,
  periodRange,
  rangeDays,
  shiftPeriod,
  udharoAgeDays,
} from "../src";

const sql = () => readFileSync(new URL("../../../supabase/migrations/20261206000026_udharo_confirm_reports.sql", import.meta.url), "utf8");

describe("pay-by days", () => {
  it("only 7, 15 or 30", () => {
    expect(PAY_BY_DAYS).toEqual([7, 15, 30]);
    expect(isPayByDays(15)).toBe(true);
    expect(isPayByDays(14)).toBe(false);
    expect(isPayByDays(0)).toBe(false);
  });
});

describe("the garage's own udharo days (migration 035)", () => {
  const sql35 = () =>
    readFileSync(new URL("../../../supabase/migrations/20261209000035_udharo_days_delivered_note.sql", import.meta.url), "utf8");

  it("any whole number of days from 1 to 90", () => {
    expect(isUdharoDays(1)).toBe(true);
    expect(isUdharoDays(90)).toBe(true);
    expect(isUdharoDays(0)).toBe(false);
    expect(isUdharoDays(91)).toBe(false);
    expect(isUdharoDays(7.5)).toBe(false);
    expect(isUdharoDays("7")).toBe(false);
  });

  it("1 to 3 choices, sorted, without repeats", () => {
    expect(cleanUdharoDays([30, 7, 7])).toEqual([7, 30]);
    expect(cleanUdharoDays([10])).toEqual([10]);
    expect(cleanUdharoDays([])).toBeNull();
    expect(cleanUdharoDays([1, 2, 3, 4])).toBeNull();
    expect(cleanUdharoDays([5, 0])).toBeNull();
  });

  it("matches the database: default 7/15/30, 1–90 days, at most 3", () => {
    const s = sql35();
    expect(s).toContain("default '{7,15,30}'");
    expect(s).toContain("cardinality(udharo_days) between 1 and 3");
    expect(s).toContain("p_days < 1 or p_days > 90");
    expect(PAY_BY_DAYS).toEqual([7, 15, 30]);
  });
});

describe("udharo age", () => {
  it("counts Nepal calendar days, not 24-hour blocks", () => {
    // Delivered 23:00 Nepal time (17:15 UTC); next morning 08:00 Nepal (02:15 UTC) is 1 day later.
    expect(udharoAgeDays("2026-12-01T17:15:00Z", new Date("2026-12-02T02:15:00Z"))).toBe(1);
    // Same Nepal day: 0
    expect(udharoAgeDays("2026-12-01T03:00:00Z", new Date("2026-12-01T17:00:00Z"))).toBe(0);
    // Never negative (clock drift)
    expect(udharoAgeDays("2026-12-05T00:00:00Z", new Date("2026-12-01T00:00:00Z"))).toBe(0);
  });
  it("buckets 0–30, 31–60, 61–90, more than 90", () => {
    expect(ageBucket(0)).toBe("0_30");
    expect(ageBucket(30)).toBe("0_30");
    expect(ageBucket(31)).toBe("31_60");
    expect(ageBucket(60)).toBe("31_60");
    expect(ageBucket(61)).toBe("61_90");
    expect(ageBucket(90)).toBe("61_90");
    expect(ageBucket(91)).toBe("90_plus");
    expect(AGE_BUCKETS).toEqual(["0_30", "31_60", "61_90", "90_plus"]);
  });
});

describe("confirmation", () => {
  const c = { amount_paisa: 150_000, document_id: "doc-1" };
  it("counts while the balance is at most the confirmed amount, on the same receipt", () => {
    expect(confirmationCovers(c, 150_000, "doc-1")).toBe(true);
    expect(confirmationCovers(c, 50_000, "doc-1")).toBe(true); // part-paid
    expect(confirmationCovers(c, 150_001, "doc-1")).toBe(false); // balance grew (a payment was voided)
    expect(confirmationCovers(c, 100_000, "doc-2")).toBe(false); // receipt replaced after the job changed
    expect(confirmationCovers(null, 100_000, "doc-1")).toBe(false);
    expect(confirmationCovers(c, 0, "doc-1")).toBe(false); // nothing owed
  });
  it("pay-by date passes the day after", () => {
    const at = (iso: string) => new Date(iso);
    expect(payByPassed("2026-12-10", at("2026-12-10T17:00:00Z"))).toBe(false); // 22:45 Nepal, still the 10th
    expect(payByPassed("2026-12-10", at("2026-12-10T18:20:00Z"))).toBe(true); // 00:05 Nepal on the 11th
  });
});

describe("report periods", () => {
  it("a BS month is its first to last day (Nepal dates, as AD)", () => {
    const r = bsMonthRange(2083, 8); // Mangsir 2083
    expect(r).toEqual({ from: "2026-11-17", to: "2026-12-15" }); // 29 Nov 2026 = 13 Mangsir (checked in Step 4)
    expect(rangeDays(r)).toBe(bsDaysInMonth(2083, 8));
  });
  it("a fiscal year runs from 1 Shrawan to the last day of Asar", () => {
    const r = fiscalYearRange(2083);
    expect(r.from).toBe(fiscalYearStart(2083));
    const next = new Date(`${fiscalYearStart(2084)}T00:00:00Z`);
    next.setUTCDate(next.getUTCDate() - 1);
    expect(r.to).toBe(next.toISOString().slice(0, 10));
    expect(rangeDays(r)).toBeGreaterThanOrEqual(365);
    expect(rangeDays(r)).toBeLessThanOrEqual(MAX_REPORT_DAYS);
  });
  it("refuses months and years outside the calendar", () => {
    expect(() => bsMonthRange(2083, 13)).toThrow();
    expect(() => fiscalYearRange(2090)).toThrow(); // needs Asar 2091, outside the calendar
  });
});

describe("report period picker", () => {
  const now = new Date("2026-12-07T10:00:00Z"); // 21 Mangsir 2083
  it("starts at this BS month or this fiscal year", () => {
    expect(currentPeriod("month", now)).toEqual({ kind: "month", year: 2083, month: 8 });
    expect(currentPeriod("fy", now)).toEqual({ kind: "fy", fy: 2083 });
    expect(periodRange(currentPeriod("month", now))).toEqual(bsMonthRange(2083, 8));
    expect(periodRange(currentPeriod("fy", now))).toEqual(fiscalYearRange(2083));
  });
  it("steps back across the year end, never into the future", () => {
    expect(shiftPeriod({ kind: "month", year: 2083, month: 1 }, -1, now)).toEqual({ kind: "month", year: 2082, month: 12 });
    expect(shiftPeriod({ kind: "month", year: 2082, month: 12 }, 1, now)).toEqual({ kind: "month", year: 2083, month: 1 });
    expect(shiftPeriod({ kind: "month", year: 2083, month: 8 }, 1, now)).toBeNull();
    expect(shiftPeriod({ kind: "fy", fy: 2083 }, -1, now)).toEqual({ kind: "fy", fy: 2082 });
    expect(shiftPeriod({ kind: "fy", fy: 2083 }, 1, now)).toBeNull();
  });
  it("stops at the edge of the calendar", () => {
    expect(shiftPeriod({ kind: "month", year: 2075, month: 1 }, -1, now)).toBeNull();
    expect(shiftPeriod({ kind: "fy", fy: 2075 }, -1, now)).toBeNull();
  });
});

describe("matches the database", () => {
  it("pay-by days, daily limit, results, buckets and report length", () => {
    const s = sql();
    expect(s).toContain(`p_days not in (${PAY_BY_DAYS.join(", ")})`);
    expect(s).toContain(`>= ${MAX_CONFIRMS_PER_JOB_PER_DAY} then return 'too_many'`);
    for (const r of CONFIRM_RESULTS) expect(s).toContain(`'${r}'`);
    for (const b of AGE_BUCKETS) expect(s).toContain(`'${b}'`);
    expect(s).toContain("when v.days <= 30 then '0_30' when v.days <= 60 then '31_60' when v.days <= 90 then '61_90'");
    expect(s).toContain(`p_to - p_from > ${MAX_REPORT_DAYS - 1}`);
  });
});
