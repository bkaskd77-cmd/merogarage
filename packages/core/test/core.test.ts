import { describe, expect, it } from "vitest";
import {
  canAssignRole,
  can,
  createGarageSchema,
  formatNpr,
  inviteMemberSchema,
  maskPhone,
  parseNepalMobile,
  rupeesToPaisa,
  sumPaisa,
  toAsciiDigits,
  toNepaliDigits,
} from "../src";

describe("digits", () => {
  it("converts both ways", () => {
    expect(toAsciiDigits("९८४१२३४५६७")).toBe("9841234567");
    expect(toNepaliDigits("2083")).toBe("२०८३");
    expect(toAsciiDigits("abc")).toBe("abc");
  });
});

describe("parseNepalMobile", () => {
  const valid: Array<[string, string]> = [
    ["9841234567", "+9779841234567"],
    ["980-123-4567", "+9779801234567"],
    ["+977 9812345678", "+9779812345678"],
    ["009779761234567", "+9779761234567"],
    ["9779861234567", "+9779861234567"],
    ["९८४१२३४५६७", "+9779841234567"],
    [" (962) 1234567 ", "+9779621234567"],
  ];
  it.each(valid)("accepts %s", (input, e164) => {
    const r = parseNepalMobile(input);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.e164).toBe(e164);
  });

  const invalid = ["", "   ", "01-4412345", "984123456", "98412345678", "9541234567", "abcdefghij", "+9198412345"];
  it.each(invalid)("rejects %s", (input) => {
    expect(parseNepalMobile(input).ok).toBe(false);
  });

  it("reports empty separately", () => {
    expect(parseNepalMobile("  ")).toEqual({ ok: false, reason: "empty" });
  });
});

describe("maskPhone", () => {
  it("never shows the middle digits", () => {
    expect(maskPhone("+9779841234567")).toBe("98XXXXXX67");
    expect(maskPhone("9841234567")).toBe("98XXXXXX67");
    expect(maskPhone("12")).toBe("XX");
  });
});

describe("money", () => {
  it("parses rupees into paisa", () => {
    expect(rupeesToPaisa("1,250.50")).toBe(125050);
    expect(rupeesToPaisa("१२५०")).toBe(125000);
    expect(rupeesToPaisa("Rs 99.5")).toBe(9950);
    expect(rupeesToPaisa("रु.500")).toBe(50000);
    expect(rupeesToPaisa(0)).toBe(0);
  });
  it("rejects bad amounts", () => {
    for (const bad of ["", "-5", "1.234", "abc", "1e5", "12..5"]) expect(rupeesToPaisa(bad)).toBeNull();
  });
  it("formats with lakh grouping", () => {
    expect(formatNpr(12345650, "en")).toBe("Rs 1,23,456.50");
    expect(formatNpr(100000000, "en")).toBe("Rs 10,00,000");
    expect(formatNpr(50000, "ne")).toBe("रु ५००");
    expect(formatNpr(-2500, "en")).toBe("-Rs 25");
  });
  it("sums safely", () => {
    expect(sumPaisa([100, 250, 50])).toBe(400);
    expect(() => sumPaisa([Number.MAX_SAFE_INTEGER, 10])).toThrow();
  });
});

describe("roles", () => {
  it("applies the permission matrix", () => {
    expect(can("owner", "garage.manage")).toBe(true);
    expect(can("manager", "garage.manage")).toBe(false);
    expect(can("mechanic", "payment.record")).toBe(false);
    expect(can("cashier", "payment.record")).toBe(true);
    expect(can("owner", "customer.archive")).toBe(true);
    expect(can("manager", "customer.archive")).toBe(true);
    expect(can("mechanic", "customer.archive")).toBe(false);
    expect(can("cashier", "customer.archive")).toBe(false);
  });
  it("stops managers from creating owners or managers", () => {
    expect(canAssignRole("manager", "mechanic")).toBe(true);
    expect(canAssignRole("manager", "owner")).toBe(false);
    expect(canAssignRole("manager", "manager")).toBe(false);
    expect(canAssignRole("mechanic", "cashier")).toBe(false);
    expect(canAssignRole("owner", "manager")).toBe(true);
  });
});

describe("schemas", () => {
  it("validates and normalizes a new garage", () => {
    const r = createGarageSchema.safeParse({ name: "  Ganesh Auto  ", phone: "९८४१२३४५६७", ward: "5" });
    expect(r.success).toBe(true);
    if (r.success) {
      expect(r.data.name).toBe("Ganesh Auto");
      expect(r.data.phone).toBe("+9779841234567");
      expect(r.data.ward).toBe(5);
    }
  });
  it("rejects bad garage input", () => {
    expect(createGarageSchema.safeParse({ name: "A", phone: "9841234567" }).success).toBe(false);
    expect(createGarageSchema.safeParse({ name: "Ganesh Auto", phone: "01-4412345" }).success).toBe(false);
  });
  it("never allows inviting an owner", () => {
    expect(inviteMemberSchema.safeParse({ phone: "9841234567", role: "owner" }).success).toBe(false);
    expect(inviteMemberSchema.safeParse({ phone: "9841234567", role: "mechanic" }).success).toBe(true);
  });
});
