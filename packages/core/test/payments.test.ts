import { describe, expect, it } from "vitest";
import { canRecordPayment, daysOverdue, paymentSchema, voidSchema, type Role } from "../src";

describe("canRecordPayment (must match the database)", () => {
  it.each([
    ["owner", false, true],
    ["manager", false, true],
    ["cashier", false, true],
    ["mechanic", false, false],
    ["mechanic", true, true],
    ["owner", true, true],
  ] as Array<[Role, boolean, boolean]>)("%s with mechanics setting %s → %s", (role, setting, ok) => {
    expect(canRecordPayment(role, setting)).toBe(ok);
  });
});

describe("paymentSchema", () => {
  it("parses a typed amount", () => {
    const r = paymentSchema.safeParse({ amount: "1,500", method: "cash", note: " advance " });
    expect(r.success).toBe(true);
    if (r.success) expect(r.data).toEqual({ amountPaisa: 150000, method: "cash", note: "advance" });
  });
  it.each(["0", "", "-5", "abc", "1.234"])("rejects amount %j", (amount) => {
    const r = paymentSchema.safeParse({ amount, method: "qr" });
    expect(r.success).toBe(false);
    if (!r.success) expect(r.error.issues[0]?.message).toBe("payment.amount");
  });
  it("rejects unknown methods", () => {
    expect(paymentSchema.safeParse({ amount: "100", method: "card" }).success).toBe(false);
  });
});

describe("voidSchema", () => {
  it("needs a reason of at least 3 characters", () => {
    expect(voidSchema.safeParse({ reason: "  " }).success).toBe(false);
    expect(voidSchema.safeParse({ reason: "wrong amount" }).success).toBe(true);
  });
});

describe("daysOverdue", () => {
  it("counts whole days since delivery", () => {
    const now = new Date("2026-11-29T10:00:00Z");
    expect(daysOverdue("2026-11-29T04:00:00Z", now)).toBe(0);
    expect(daysOverdue("2026-11-19T10:00:00Z", now)).toBe(10);
    expect(daysOverdue(null, now)).toBe(0);
  });
});
