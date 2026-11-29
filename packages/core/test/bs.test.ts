import { describe, expect, it } from "vitest";
import { adToBs, bsMonthStartAd, BS_MAX_YEAR, BS_MIN_YEAR, bsDaysInMonth, bsToAd, formatBs, nepalDateBs } from "../src";

const iso = (d: Date) => d.toISOString().slice(0, 10);

/** Month starts checked against the published Nepali calendar (nepalicalendar.rat32.com, Nov 2026). */
const OFFICIAL: Array<[number, number, string, number]> = [
  // [BS year, BS month, AD date of day 1, days in month]
  [2081, 1, "2024-04-13", 31],
  [2081, 2, "2024-05-14", 32],
  [2081, 12, "2025-03-14", 31],
  [2082, 1, "2025-04-14", 31],
  [2082, 2, "2025-05-15", 31],
  [2082, 7, "2025-10-18", 30],
  [2083, 1, "2026-04-14", 31],
  [2083, 2, "2026-05-15", 31],
  [2083, 8, "2026-11-17", 29],
  [2083, 9, "2026-12-16", 30],
  [2083, 10, "2027-01-15", 29],
  [2083, 11, "2027-02-13", 30],
  [2083, 12, "2027-03-15", 30],
  [2084, 1, "2027-04-14", 31],
];

describe("BS calendar against the official calendar", () => {
  it.each(OFFICIAL)("%s-%s starts on %s and has %s days", (y, m, ad, days) => {
    expect(iso(bsToAd(y, m, 1))).toBe(ad);
    expect(bsDaysInMonth(y, m)).toBe(days);
    expect(adToBs(ad)).toEqual({ year: y, month: m, day: 1 });
  });
  it("today's anchor: 29 Nov 2026 = 13 Mangsir 2083", () => {
    expect(adToBs("2026-11-29")).toEqual({ year: 2083, month: 8, day: 13 });
  });
});

describe("BS conversion", () => {
  it("round-trips every day in the supported range", () => {
    let d = bsToAd(BS_MIN_YEAR, 1, 1);
    const end = bsToAd(BS_MAX_YEAR, 12, bsDaysInMonth(BS_MAX_YEAR, 12));
    let count = 0;
    while (d.getTime() <= end.getTime()) {
      const bs = adToBs(d)!;
      expect(iso(bsToAd(bs.year, bs.month, bs.day))).toBe(iso(d));
      d = new Date(d.getTime() + 86_400_000);
      count++;
    }
    expect(count).toBeGreaterThan(365 * (BS_MAX_YEAR - BS_MIN_YEAR));
  });
  it("uses Nepal time for timestamps (UTC+5:45)", () => {
    expect(nepalDateBs("2026-11-28T18:30:00Z")).toEqual({ year: 2083, month: 8, day: 13 }); // 00:15 in Nepal
    expect(nepalDateBs("2026-11-28T18:00:00Z")).toEqual({ year: 2083, month: 8, day: 12 }); // 23:45 in Nepal
  });
  it("returns null outside the supported years", () => {
    expect(adToBs("1990-01-01")).toBeNull();
    expect(adToBs("2040-01-01")).toBeNull();
    expect(() => bsToAd(2083, 13, 1)).toThrow();
    expect(() => bsToAd(2083, 8, 30)).toThrow(); // Mangsir 2083 has 29 days
  });
});

describe("formatBs", () => {
  it("writes Nepali and English", () => {
    expect(formatBs({ year: 2083, month: 8, day: 13 }, "ne")).toBe("२०८३ मंसिर १३");
    expect(formatBs({ year: 2083, month: 8, day: 13 }, "en")).toBe("13 Mangsir 2083");
  });
});

describe("bsMonthStartAd", () => {
  it("returns the AD date of the 1st of the BS month", () => {
    expect(bsMonthStartAd("2024-04-13")).toBe("2024-04-13"); // 1 Baisakh 2081 itself
    expect(bsMonthStartAd("2024-05-01")).toBe("2024-04-13"); // still Baisakh 2081
    expect(bsMonthStartAd("2024-04-12")).toBe(iso(bsToAd(2080, 12, 1))); // last day of Chaitra 2080
  });
  it("is null outside the calendar table", () => {
    expect(bsMonthStartAd("1990-01-01")).toBeNull();
  });
});
