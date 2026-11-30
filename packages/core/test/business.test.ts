import { describe, expect, it } from "vitest";
import { activeTypes, canRequestVerification, isVisibleToOthers, needsCheckToEnable, panSchema } from "../src";

describe("business types", () => {
  it("a dealer service centre needs our check; the others are self-serve", () => {
    expect(needsCheckToEnable("dealer_service")).toBe(true);
    expect(needsCheckToEnable("garage")).toBe(false);
    expect(needsCheckToEnable("parts_seller")).toBe(false);
    expect(needsCheckToEnable("fleet")).toBe(false);
    expect(needsCheckToEnable("used_dealer")).toBe(false);
  });
  it("only active types count, in a stable order", () => {
    expect(
      activeTypes([
        { type: "fleet", status: "active" },
        { type: "dealer_service", status: "requested" },
        { type: "garage", status: "active" },
        { type: "parts_seller", status: "suspended" },
      ]),
    ).toEqual(["garage", "fleet"]);
  });
});

describe("verification", () => {
  it.each([
    ["unverified", true, false],
    ["pending", false, false],
    ["verified", false, true],
    ["rejected", true, false],
    ["suspended", false, false],
  ] as const)("%s → can request %s, visible %s", (s, request, visible) => {
    expect(canRequestVerification(s)).toBe(request);
    expect(isVisibleToOthers(s)).toBe(visible);
  });
});

describe("panSchema", () => {
  it("accepts 9 digits, also Nepali digits and spaces", () => {
    expect(panSchema.parse("123456789")).toBe("123456789");
    expect(panSchema.parse("१२३ ४५६ ७८९")).toBe("123456789");
  });
  it.each(["12345678", "1234567890", "12345678a", ""])("rejects %j", (v) => {
    const r = panSchema.safeParse(v);
    expect(r.success).toBe(false);
    if (!r.success) expect(r.error.issues[0]?.message).toBe("business.pan");
  });
});
