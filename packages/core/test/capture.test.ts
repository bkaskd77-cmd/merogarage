import { describe, expect, it } from "vitest";
import {
  batteryReadingSchema,
  chassisKey,
  deliveryChecks,
  hasDriveBattery,
  jobLineSchema,
  vehicleAttributesSchema,
} from "../src";

describe("chassis number", () => {
  it("normalises spaces, dashes, dots, slashes, case and Devanagari digits", () => {
    expect(chassisKey(" me4-jc 451.2/ab ")).toBe("ME4JC4512AB");
    expect(chassisKey("MBLHA10A१२३४५")).toBe("MBLHA10A12345");
    expect(chassisKey("MA3EWB22S00123456")).toBe("MA3EWB22S00123456");
  });
  it("refuses too short, too long and non-Latin letters", () => {
    expect(chassisKey("AB12")).toBeNull();
    expect(chassisKey("A".repeat(21))).toBeNull();
    expect(chassisKey("क१२३४५६७")).toBeNull();
    expect(chassisKey("straße123")).toBeNull();
    expect(chassisKey("")).toBeNull();
  });
  it("is an optional vehicle attribute, stored normalised", () => {
    const r = vehicleAttributesSchema.safeParse({ kind: "car", fuel: "hybrid", chassis_no: "ma3-ewb 22s" });
    expect(r.success).toBe(true);
    if (r.success) expect(r.data.chassis_no).toBe("MA3EWB22S");
    expect(vehicleAttributesSchema.safeParse({ kind: "car", fuel: "petrol" }).success).toBe(true);
    const bad = vehicleAttributesSchema.safeParse({ kind: "car", fuel: "petrol", chassis_no: "x" });
    expect(bad.success).toBe(false);
    if (!bad.success) expect(bad.error.issues[0]?.message).toBe("vehicle.chassis");
  });
});

describe("battery health", () => {
  it("only EVs and hybrids are asked", () => {
    expect(hasDriveBattery("electric")).toBe(true);
    expect(hasDriveBattery("hybrid")).toBe(true);
    expect(hasDriveBattery("petrol")).toBe(false);
    expect(hasDriveBattery(undefined)).toBe(false);
  });
  it("reads whole percent 1–100 in any digits", () => {
    expect(batteryReadingSchema.parse({ sohPct: "92", method: "vehicle_display" })).toEqual({ sohPct: 92, method: "vehicle_display" });
    expect(batteryReadingSchema.parse({ sohPct: "९२ %", method: "tester", device: "  Foxwell BT705 " })).toEqual({
      sohPct: 92,
      method: "tester",
      device: "Foxwell BT705",
    });
    expect(batteryReadingSchema.parse({ sohPct: "100", method: "bms_app", device: "  " }).device).toBeUndefined();
  });
  it("refuses impossible values with clear messages", () => {
    for (const soh of ["0", "101", "9.5", "", "abc", "-5"]) {
      const r = batteryReadingSchema.safeParse({ sohPct: soh, method: "tester" });
      expect(r.success).toBe(false);
      if (!r.success) expect(r.error.issues[0]?.message).toBe("battery.soh");
    }
    const m = batteryReadingSchema.safeParse({ sohPct: "90", method: "guess" });
    expect(m.success).toBe(false);
    if (!m.success) expect(m.error.issues[0]?.message).toBe("battery.method");
    expect(batteryReadingSchema.safeParse({ sohPct: "90", method: "tester", device: "x".repeat(61) }).success).toBe(false);
  });
});

describe("part source on lines", () => {
  const base = { description: "Brake pad", qty: "1", unitPrice: "450" };
  it("old lines without part details stay exactly the same", () => {
    expect(jobLineSchema.parse({ kind: "part", ...base })).toEqual({ kind: "part", description: "Brake pad", qty: 1, unitPricePaisa: 45000 });
    expect(Object.keys(jobLineSchema.parse({ kind: "part", ...base })).sort()).toEqual(["description", "kind", "qty", "unitPricePaisa"]);
  });
  it("keeps source, seller, brand and part number on part lines", () => {
    expect(
      jobLineSchema.parse({ kind: "part", ...base, partSource: "local_seller", sellerName: " Shrestha Auto Parts ", partBrand: " Bosch ", partNumber: " BP-123 " }),
    ).toEqual({
      kind: "part",
      description: "Brake pad",
      qty: 1,
      unitPricePaisa: 45000,
      partSource: "local_seller",
      sellerName: "Shrestha Auto Parts",
      partBrand: "Bosch",
      partNumber: "BP-123",
    });
  });
  it("drops the seller where it makes no sense, and all part details on labour", () => {
    expect(jobLineSchema.parse({ kind: "part", ...base, partSource: "customer_brought", sellerName: "X" }).sellerName).toBeUndefined();
    expect(jobLineSchema.parse({ kind: "labour", ...base, partSource: "genuine_dealer", partBrand: "Honda" })).toEqual({
      kind: "labour",
      description: "Brake pad",
      qty: 1,
      unitPricePaisa: 45000,
    });
  });
  it("refuses unknown sources and long texts", () => {
    expect(jobLineSchema.safeParse({ kind: "part", ...base, partSource: "smuggled" }).success).toBe(false);
    const r = jobLineSchema.safeParse({ kind: "part", ...base, partNumber: "x".repeat(41) });
    expect(r.success).toBe(false);
    if (!r.success) expect(r.error.issues[0]?.message).toBe("line.partNumber");
  });
});

describe("delivery check", () => {
  it("asks for an after photo, and battery health on EVs only", () => {
    expect(deliveryChecks({ fuel: "petrol", hasAfterPhoto: false, hasBatteryReading: false })).toEqual(["after_photo"]);
    expect(deliveryChecks({ fuel: "electric", hasAfterPhoto: false, hasBatteryReading: false })).toEqual(["after_photo", "battery"]);
    expect(deliveryChecks({ fuel: "hybrid", hasAfterPhoto: true, hasBatteryReading: true })).toEqual([]);
  });
});
