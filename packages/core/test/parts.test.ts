import { describe, expect, it } from "vitest";
import {
  comparePartsForList,
  expectedOnFor,
  partIsLate,
  partOrderSchema,
  partRequestSchema,
  partsAskMessage,
  partSellerSchema,
  type AskTemplates,
  type PartStatus,
} from "../src/parts";

const T: AskTemplates = {
  intro: "Namaste. Do you have these parts for {vehicle}?",
  vehicleUnknown: "a vehicle",
  fuel: { petrol: "petrol", electric: "electric" },
  chassis: "Chassis no.: {chassis}",
  partNo: "part no.",
  outro: "Price and when ready? — {garage}, {phone}",
};
// 10:00 Nepal time on 7 Dec 2026
const now = new Date("2026-12-07T04:15:00Z");

describe("parts: input checks", () => {
  it("needs a name; qty defaults to 1 and stays within 1–999", () => {
    expect(partRequestSchema.parse({ name: "  Clutch plate " })).toEqual({ name: "Clutch plate", qty: 1, partNumber: undefined, note: undefined });
    expect(partRequestSchema.safeParse({ name: " " }).success).toBe(false);
    expect(partRequestSchema.safeParse({ name: "x", qty: 0 }).success).toBe(false);
    expect(partRequestSchema.safeParse({ name: "x", qty: 1000 }).success).toBe(false);
    expect(partRequestSchema.parse({ name: "x", partNumber: "  " }).partNumber).toBeUndefined();
  });

  it("a seller needs a name; the phone is optional but must be a Nepali mobile", () => {
    expect(partSellerSchema.parse({ name: "Teku Auto" })).toEqual({ name: "Teku Auto", phone: undefined });
    expect(partSellerSchema.parse({ name: "Teku Auto", phone: "" }).phone).toBeUndefined();
    expect(partSellerSchema.parse({ name: "Teku Auto", phone: "९८०१२३४५६७" }).phone).toBe("+9779801234567");
    expect(partSellerSchema.safeParse({ name: "Teku Auto", phone: "01-4250000" }).success).toBe(false);
  });

  it("ordering needs an expected date", () => {
    expect(partOrderSchema.safeParse({}).success).toBe(false);
    expect(partOrderSchema.safeParse({ expectedOn: "2026-12-10", quality: "genuine" }).success).toBe(true);
    expect(partOrderSchema.safeParse({ expectedOn: "2026-12-10", quality: "fake" }).success).toBe(false);
  });
});

describe("parts: late and order", () => {
  it("late = ordered and the expected date is before Nepal's today", () => {
    expect(partIsLate({ status: "ordered", expected_on: "2026-12-06" }, now)).toBe(true);
    expect(partIsLate({ status: "ordered", expected_on: "2026-12-07" }, now)).toBe(false);
    expect(partIsLate({ status: "arrived", expected_on: "2026-12-01" }, now)).toBe(false);
    expect(partIsLate({ status: "ordered", expected_on: null }, now)).toBe(false);
    // 23:50 UTC on 6 Dec is already 7 Dec in Nepal
    expect(partIsLate({ status: "ordered", expected_on: "2026-12-06" }, new Date("2026-12-06T23:50:00Z"))).toBe(true);
  });

  it("quick picks count from Nepal's today", () => {
    expect(expectedOnFor(0, now)).toBe("2026-12-07");
    expect(expectedOnFor(7, now)).toBe("2026-12-14");
  });

  it("list: late first, then by expected date, then oldest added", () => {
    const p = (id: string, status: PartStatus, expected_on: string | null, created_at = "2026-12-01T00:00:00Z") => ({ id, status, expected_on, created_at });
    const list = [p("a", "to_get", null), p("b", "ordered", "2026-12-09"), p("c", "ordered", "2026-12-05"), p("d", "asked", null, "2026-11-30T00:00:00Z")];
    expect(list.sort(comparePartsForList(now)).map((x) => x.id)).toEqual(["c", "b", "d", "a"]);
  });
});

describe("parts: message to sellers", () => {
  const base = {
    lang: "en" as const,
    garage: "Ganesh Auto",
    garagePhone: "9801234567",
    vehicle: { make: "Honda", model: "Shine", fuel: "petrol", chassis_no: "ME4JC1234K5678901" },
    parts: [
      { name: "Clutch plate", qty: 1, part_number: "22201-K" },
      { name: "Brake shoe", qty: 2 },
    ],
    includeChassis: false,
  };

  it("lists the vehicle and parts, ends with the garage", () => {
    expect(partsAskMessage(base, T)).toBe(
      "Namaste. Do you have these parts for Honda Shine (petrol)?\n1) Clutch plate (part no. 22201-K)\n2) Brake shoe × 2\nPrice and when ready? — Ganesh Auto, 9801234567",
    );
  });

  it("adds the chassis number only when asked", () => {
    expect(partsAskMessage(base, T)).not.toContain("ME4JC");
    expect(partsAskMessage({ ...base, includeChassis: true }, T)).toContain("Chassis no.: ME4JC1234K5678901");
  });

  it("never carries customer data (there is no field for it) and copes with missing details", () => {
    const msg = partsAskMessage({ ...base, garagePhone: null, vehicle: { fuel: "electric" } }, T);
    expect(msg.startsWith("Namaste. Do you have these parts for a vehicle (electric)?")).toBe(true);
    expect(msg.endsWith("— Ganesh Auto")).toBe(true);
  });

  it("uses Nepali digits in Nepali", () => {
    const msg = partsAskMessage({ ...base, lang: "ne" }, T);
    expect(msg).toContain("१) Clutch plate");
    expect(msg).toContain("Brake shoe × २");
  });
});
