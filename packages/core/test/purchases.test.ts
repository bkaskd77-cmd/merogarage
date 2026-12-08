import { describe, expect, it } from "vitest";
import { canSeeCosts, purchaseCredit, purchaseDateOk, purchaseSchema, sellerEditSchema } from "../src/purchases";

// 10:00 Nepal time on 8 Dec 2026
const now = new Date("2026-12-08T04:15:00Z");
const base = { description: "Clutch plate", cost: "1200", boughtOn: "2026-12-08" };

describe("who sees costs", () => {
  it("owner, manager and cashier; never a mechanic (same as the database)", () => {
    expect(["owner", "manager", "cashier", "mechanic"].map((r) => canSeeCosts(r as never))).toEqual([true, true, true, false]);
  });
});

describe("seller book", () => {
  it("keeps name and phone rules, adds area, notes and what the seller sells", () => {
    expect(sellerEditSchema.parse({ name: " Teku Auto ", phone: "9801234567", area: " Teku ", notes: "", sells: ["two_wheeler", "ev"] })).toEqual({
      name: "Teku Auto",
      phone: "+9779801234567",
      area: "Teku",
      notes: undefined,
      sells: ["two_wheeler", "ev"],
    });
    expect(sellerEditSchema.parse({ name: "X" }).sells).toEqual([]);
    expect(sellerEditSchema.safeParse({ name: "X", sells: ["boat"] }).success).toBe(false);
    expect(sellerEditSchema.safeParse({ name: "X", area: "a".repeat(61) }).success).toBe(false);
  });
});

describe("purchases", () => {
  it("paid in full: everything paid now, nothing owed", () => {
    const p = purchaseSchema.parse({ ...base, paid: "full", method: "cash" });
    expect(p).toEqual({ description: "Clutch plate", qty: 1, costPaisa: 120000, paidNowPaisa: 120000, method: "cash", boughtOn: "2026-12-08" });
    expect(purchaseCredit({ cost_paisa: p.costPaisa, paid_now_paisa: p.paidNowPaisa })).toBe(0);
  });

  it("on credit: nothing paid, no method, all owed", () => {
    const p = purchaseSchema.parse({ ...base, paid: "credit", method: "cash" });
    expect(p.paidNowPaisa).toBe(0);
    expect(p.method).toBeNull();
    expect(purchaseCredit({ cost_paisa: p.costPaisa, paid_now_paisa: p.paidNowPaisa })).toBe(120000);
  });

  it("part paid: more than 0 and less than the cost", () => {
    expect(purchaseSchema.parse({ ...base, paid: "part", paidNow: "500", method: "qr" }).paidNowPaisa).toBe(50000);
    for (const paidNow of ["0", "1200", "1500", "abc", ""]) {
      const r = purchaseSchema.safeParse({ ...base, paid: "part", paidNow, method: "qr" });
      expect(r.success).toBe(false);
      if (!r.success) expect(r.error.issues[0]?.message).toBe("purchase.paidNow");
    }
  });

  it("needs a cost, and a method when something is paid", () => {
    expect(purchaseSchema.safeParse({ ...base, cost: "0", paid: "credit" }).success).toBe(false);
    const r = purchaseSchema.safeParse({ ...base, paid: "full" });
    expect(r.success).toBe(false);
    if (!r.success) expect(r.error.issues[0]?.message).toBe("purchase.method");
  });

  it("date: today or up to 60 days back, never ahead (Nepal's today)", () => {
    expect(purchaseDateOk("2026-12-08", now)).toBe(true);
    expect(purchaseDateOk("2026-10-09", now)).toBe(true);
    expect(purchaseDateOk("2026-10-08", now)).toBe(false);
    expect(purchaseDateOk("2026-12-09", now)).toBe(false);
    // 23:00 UTC on 8 Dec is already 9 Dec in Nepal
    expect(purchaseDateOk("2026-12-09", new Date("2026-12-08T23:00:00Z"))).toBe(true);
  });
});
