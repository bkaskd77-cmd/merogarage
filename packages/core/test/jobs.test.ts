import { describe, expect, it } from "vitest";
import {
  canMoveJob,
  jobLineSchema,
  jobTotals,
  lineTotalPaisa,
  newJobSchema,
  nextStatus,
  parseQty,
  type JobStatus,
  type Role,
} from "../src";

describe("lineTotalPaisa (must match the database: round half away from zero)", () => {
  it.each([
    [1, 85000, 85000],
    [2, 85000, 170000],
    [1.5, 12345, 18518], // 18517.5 → 18518
    [0.25, 333, 83], // 83.25 → 83
    [0.5, 1, 1], // 0.5 → 1
    [3, 0, 0],
    [9999.99, 1_000_000_000, 9_999_990_000_000],
  ])("%s × %s = %s", (qty, unit, total) => {
    expect(lineTotalPaisa(qty, unit)).toBe(total);
  });
});

describe("parseQty", () => {
  it.each([
    ["1", 1],
    ["1.5", 1.5],
    ["१.५", 1.5],
    [" 2 ", 2],
    ["0.25", 0.25],
    ["9999.99", 9999.99],
  ])("accepts %j", (input, qty) => {
    expect(parseQty(input)).toBe(qty);
  });
  it.each(["", "0", "0.00", "-1", "1.234", "10000", "abc", "1,5"])("rejects %j", (input) => {
    expect(parseQty(input)).toBeNull();
  });
});

describe("jobTotals", () => {
  const lines = [
    { qty: 1, unitPricePaisa: 85000 },
    { qty: 1.5, unitPricePaisa: 12345 },
  ];
  it("adds lines and subtracts the discount", () => {
    expect(jobTotals(lines, 1000)).toEqual({ subtotal: 103518, discount: 1000, total: 102518 });
  });
  it("never lets the discount exceed the subtotal or go negative", () => {
    expect(jobTotals(lines, 999999)).toEqual({ subtotal: 103518, discount: 103518, total: 0 });
    expect(jobTotals(lines, -5)).toEqual({ subtotal: 103518, discount: 0, total: 103518 });
    expect(jobTotals([], 500)).toEqual({ subtotal: 0, discount: 0, total: 0 });
  });
});

describe("canMoveJob (must match the database trigger)", () => {
  const cases: Array<[JobStatus, JobStatus, Role, boolean]> = [
    ["received", "working", "mechanic", true],
    ["working", "waiting_parts", "mechanic", true],
    ["ready", "working", "cashier", true],
    ["ready", "delivered", "cashier", true],
    ["received", "delivered", "mechanic", true],
    ["working", "cancelled", "mechanic", false],
    ["working", "cancelled", "cashier", false],
    ["working", "cancelled", "manager", true],
    ["received", "cancelled", "owner", true],
    ["delivered", "ready", "mechanic", false],
    ["delivered", "ready", "manager", true],
    ["cancelled", "ready", "owner", true],
    ["delivered", "working", "owner", false],
    ["delivered", "cancelled", "owner", false],
    ["received", "received", "owner", false],
  ];
  it.each(cases)("%s → %s by %s: %s", (from, to, role, ok) => {
    expect(canMoveJob(from, to, role)).toBe(ok);
  });
});

describe("nextStatus", () => {
  it.each([
    ["received", "working"],
    ["working", "ready"],
    ["waiting_parts", "working"],
    ["ready", "delivered"],
    ["delivered", null],
    ["cancelled", null],
  ] as const)("%s → %s", (from, to) => {
    expect(nextStatus(from)).toBe(to);
  });
});

describe("job schemas", () => {
  it("parses a line typed at the counter", () => {
    const r = jobLineSchema.safeParse({ kind: "part", description: " Engine oil ", qty: "1", unitPrice: "850" });
    expect(r.success).toBe(true);
    if (r.success) expect(r.data).toEqual({ kind: "part", description: "Engine oil", qty: 1, unitPricePaisa: 85000 });
  });
  it("rejects bad lines with clear messages", () => {
    const r = jobLineSchema.safeParse({ kind: "part", description: "", qty: "0", unitPrice: "abc" });
    expect(r.success).toBe(false);
    if (!r.success) expect(r.error.issues.map((i) => i.message).sort()).toEqual(["line.description", "line.price", "line.qty"]);
  });
  it("requires a complaint for a new job", () => {
    const ids = { assetId: "00000000-0000-4000-8000-000000000001", customerId: "00000000-0000-4000-8000-000000000002" };
    expect(newJobSchema.safeParse({ ...ids, complaint: "  " }).success).toBe(false);
    const ok = newJobSchema.safeParse({ ...ids, complaint: "Servicing", odometerKm: "12500" });
    expect(ok.success).toBe(true);
    if (ok.success) expect(ok.data.odometerKm).toBe(12500);
  });
});
