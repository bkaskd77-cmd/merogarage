import { describe, expect, it } from "vitest";
import cases from "./fixtures/plates.json";
import {
  addVehicleSchema,
  formatPlate,
  guessVehicleKind,
  isRecognizedPlate,
  plateKey,
  vehicleAttributesSchema,
} from "../src";

type Case = { in: string; key: string | null; note?: string };
const fixture = cases as Case[];

describe("plateKey (shared fixture, also run in SQL)", () => {
  it("has at least 60 cases", () => {
    expect(fixture.length).toBeGreaterThanOrEqual(60);
  });
  it.each(fixture.map((c) => [c.in, c.key] as const))("%j → %j", (input, key) => {
    expect(plateKey(input)).toBe(key);
  });
});

describe("formatPlate", () => {
  it("shows Latin and Devanagari", () => {
    expect(formatPlate("BA-86-PA-4567", "en")).toBe("BA 86 PA 4567");
    expect(formatPlate("BA-86-PA-4567", "ne")).toBe("बा ८६ प ४५६७");
    expect(formatPlate("BA-4-BA-45", "ne")).toBe("बा ४ ब ४५");
    expect(formatPlate("P-3-1-2-PA-5678", "en")).toBe("P3 1 2 PA 5678");
    expect(formatPlate("P-3-1-2-PA-5678", "ne")).toBe("प्रदेश ३ १ २ प ५६७८");
  });
  it("round-trips: the shown text gives back the same key", () => {
    for (const c of fixture) {
      if (!c.key) continue;
      expect(plateKey(formatPlate(c.key, "en"))).toBe(c.key);
      expect(plateKey(formatPlate(c.key, "ne"))).toBe(c.key);
    }
  });
});

describe("guessVehicleKind", () => {
  it.each([
    ["BA-86-PA-4567", "two_wheeler"],
    ["BA-3-PHA-23", "two_wheeler"],
    ["BA-4-BA-45", "two_wheeler"],
    ["P-3-1-1-A-1234", "two_wheeler"],
    ["BA-1-CHA-2345", "car"],
    ["BA-2-JA-111", "car"],
    ["BA-1-KHA-6789", "other"],
    ["3-1-1-Q-1234", null],
  ] as const)("%s → %s", (key, kind) => {
    expect(guessVehicleKind(key)).toBe(kind);
  });
});

describe("isRecognizedPlate", () => {
  it.each(["BA-86-PA-4567", "ME-4-PA-123", "P-3-1-2-PA-5678", "3-1-1-A-1234"])("knows %s", (k) => {
    expect(isRecognizedPlate(k)).toBe(true);
  });
  it.each(["PA-1234", "BA-PA-1234", "XX-1-PA-1"])("flags %s for checking", (k) => {
    expect(isRecognizedPlate(k)).toBe(false);
  });
});

describe("vehicle schemas", () => {
  it("accepts a normal two-wheeler", () => {
    const r = addVehicleSchema.safeParse({
      plate: "ba 86 pa 4567",
      vehicle: { kind: "two_wheeler", fuel: "petrol", make: "Honda", model: "Shine" },
      customer: { name: " Ram ", phone: "9841234567" },
      reminderConsent: true,
    });
    expect(r.success).toBe(true);
    if (r.success) {
      expect(r.data.plate).toEqual({ raw: "ba 86 pa 4567", key: "BA-86-PA-4567" });
      expect(r.data.customer).toEqual({ name: "Ram", phone: "+9779841234567" });
    }
  });
  it("requires plate, phone and name", () => {
    const r = addVehicleSchema.safeParse({
      plate: "1234",
      vehicle: { kind: "two_wheeler", fuel: "petrol" },
      customer: { name: "  ", phone: "123" },
      reminderConsent: false,
    });
    expect(r.success).toBe(false);
    if (!r.success) {
      const msgs = r.error.issues.map((i) => i.message).sort();
      expect(msgs).toEqual(["customer_name.required", "phone.invalid", "plate.invalid"]);
    }
  });
  it("rejects unknown vehicle fields", () => {
    expect(vehicleAttributesSchema.safeParse({ kind: "car", fuel: "petrol", owner: "x" }).success).toBe(false);
    expect(vehicleAttributesSchema.safeParse({ kind: "truck", fuel: "petrol" }).success).toBe(false);
  });
});
