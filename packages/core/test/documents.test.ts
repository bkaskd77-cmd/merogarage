import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { cancelReasonSchema, docNumberLabel, FISCAL_YEARS, fiscalYearLabel, fiscalYearOf, fiscalYearStart } from "../src";

describe("Nepali fiscal year (from 1 Shrawan)", () => {
  it("starts on 1 Shrawan, Nepal time", () => {
    expect(fiscalYearStart(2083)).toBe("2026-07-17");
    expect(fiscalYearStart(2082)).toBe("2025-07-17");
    expect(fiscalYearOf("2026-07-16T18:14:00Z")).toBe(2082); // 23:59 in Nepal
    expect(fiscalYearOf("2026-07-16T18:15:00Z")).toBe(2083); // 00:00 in Nepal, 1 Shrawan 2083
    expect(fiscalYearOf("2026-12-06T06:00:00Z")).toBe(2083);
    expect(fiscalYearOf("2027-04-14T06:00:00Z")).toBe(2083); // new BS year (Baisakh) is still the same fiscal year
  });
  it("labels like 2083/84, in Nepali digits too", () => {
    expect(fiscalYearLabel(2083)).toBe("2083/84");
    expect(fiscalYearLabel(2099)).toBe("2099/00");
    expect(fiscalYearLabel(2083, "ne")).toBe("२०८३/८४");
    expect(docNumberLabel("receipt", 2083, 12)).toBe("R-12 · 2083/84");
    expect(docNumberLabel("estimate", 2083, 3, "ne")).toBe("E-३ · २०८३/८४");
  });
  it("the database table has exactly the same start dates", () => {
    const sql = readFileSync(new URL("../../../supabase/migrations/20261206000022_documents.sql", import.meta.url), "utf8");
    const rows = [...sql.matchAll(/\((\d{4}), date '(\d{4}-\d{2}-\d{2})'\)/g)].map((m) => [Number(m[1]), m[2]]);
    expect(rows).toEqual(FISCAL_YEARS.map((y) => [y, fiscalYearStart(y)]));
  });
});

describe("cancel reason", () => {
  it("is required, 3–200 characters", () => {
    expect(cancelReasonSchema.safeParse("  Wrong price ").data).toBe("Wrong price");
    expect(cancelReasonSchema.safeParse(" x ").success).toBe(false);
    expect(cancelReasonSchema.safeParse("x".repeat(201)).success).toBe(false);
  });
});
