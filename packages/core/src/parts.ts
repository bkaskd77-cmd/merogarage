import { z } from "zod";
import { toNepaliDigits } from "./digits";
import { addDays, nepalToday } from "./reminders";
import { isoDateSchema, nepalMobileSchema } from "./schemas";

/**
 * Parts desk, Part A (docs/specs/parts-desk.md): parts a job still needs, asked → ordered → arrived.
 * Sellers stay off the platform: the garage asks from its own phone and keeps its own record here.
 * Must match the checks in the database (migration 029).
 */

export const PART_STATUSES = ["to_get", "asked", "ordered", "arrived", "not_needed"] as const;
export type PartStatus = (typeof PART_STATUSES)[number];
/** Still waiting for something (shown on Today and in the parts list). */
export const OPEN_PART_STATUSES = ["to_get", "asked", "ordered"] as const satisfies readonly PartStatus[];
export const isOpenPart = (s: PartStatus) => (OPEN_PART_STATUSES as readonly string[]).includes(s);

/** What the seller promised. "Genuine" is the seller's word; MeroGarage never certifies it. */
export const PART_QUALITIES = ["genuine", "local", "used"] as const;
export type PartQuality = (typeof PART_QUALITIES)[number];

export const MAX_PARTS_PER_JOB = 30;
export const MAX_PARTS_PER_ASK = 20;
export const PART_QTY_MAX = 999;

const optionalText = (max: number, key: string) =>
  z
    .string()
    .trim()
    .max(max, key)
    .optional()
    .transform((v) => v || undefined);

export const partRequestSchema = z.object({
  name: z.string().trim().min(1, "part.name").max(80, "part.name"),
  qty: z.number().positive("part.qty").max(PART_QTY_MAX, "part.qty").default(1),
  partNumber: optionalText(40, "part.number"),
  note: optionalText(200, "part.note"),
});
export type PartRequestInput = z.infer<typeof partRequestSchema>;

/** A seller in the garage's own (private) seller book. Phone optional; a Nepali mobile so the garage can message it. */
export const partSellerSchema = z.object({
  name: z.string().trim().min(1, "seller.name").max(80, "seller.name"),
  phone: z
    .string()
    .optional()
    .transform((v) => (v ?? "").trim())
    .pipe(z.union([z.literal("").transform(() => undefined), nepalMobileSchema])),
});
export type PartSellerInput = z.infer<typeof partSellerSchema>;

/** Ordering needs an expected date (that is what makes a part "late"); the seller and quality are optional. */
export const partOrderSchema = z.object({
  expectedOn: isoDateSchema,
  sellerId: z.string().uuid().optional(),
  quality: z.enum(PART_QUALITIES).optional(),
});
export type PartOrderInput = z.infer<typeof partOrderSchema>;

/** Quick picks for the expected date. */
export const EXPECTED_PICKS = [0, 1, 3, 7] as const;
export const expectedOnFor = (daysFromToday: number, now: Date = new Date()) => addDays(nepalToday(now), daysFromToday);

/** Ordered, not arrived, and the expected date is before Nepal's today. */
export function partIsLate(p: { status: PartStatus; expected_on: string | null }, now: Date = new Date()): boolean {
  return p.status === "ordered" && !!p.expected_on && p.expected_on < nepalToday(now);
}

/** Parts list order: late first, then by expected date (none last), then oldest added first. */
export function comparePartsForList<T extends { status: PartStatus; expected_on: string | null; created_at: string }>(now: Date = new Date()) {
  return (a: T, b: T) => {
    const la = partIsLate(a, now) ? 0 : 1;
    const lb = partIsLate(b, now) ? 0 : 1;
    if (la !== lb) return la - lb;
    const ea = a.expected_on ?? "9999-12-31";
    const eb = b.expected_on ?? "9999-12-31";
    if (ea !== eb) return ea < eb ? -1 : 1;
    return a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : 0;
  };
}

// ---------------------------------------------------------------- the message to sellers
export type AskVehicle = { make?: string; model?: string; fuel?: string; chassis_no?: string };
export type AskPart = { name: string; qty: number; part_number?: string | null };
export type AskTemplates = {
  /** "Namaste. Do you have these parts for {vehicle}?" */
  intro: string;
  /** Used when the vehicle has no make or model, e.g. "a two-wheeler". */
  vehicleUnknown: string;
  /** Fuel names, e.g. { petrol: "petrol" }. */
  fuel: Record<string, string>;
  /** "Chassis no.: {chassis}" */
  chassis: string;
  /** "part no." */
  partNo: string;
  /** "Price and when ready? — {garage}, {phone}" */
  outro: string;
};

/**
 * The text the garage shares with a seller (WhatsApp / Viber / SMS). Vehicle and parts only:
 * never the customer's name, phone or plate. The chassis number only when the garage ticks it.
 */
export function partsAskMessage(
  x: { lang: "ne" | "en"; garage: string; garagePhone?: string | null; vehicle: AskVehicle; parts: AskPart[]; includeChassis: boolean },
  T: AskTemplates,
): string {
  const dig = (v: string | number) => (x.lang === "ne" ? toNepaliDigits(String(v)) : String(v));
  const name = [x.vehicle.make, x.vehicle.model].map((s) => s?.trim()).filter(Boolean).join(" ") || T.vehicleUnknown;
  const fuel = x.vehicle.fuel ? T.fuel[x.vehicle.fuel] : undefined;
  const vehicle = fuel ? `${name} (${fuel})` : name;
  const lines = x.parts.slice(0, MAX_PARTS_PER_ASK).map((p, i) => {
    const qty = Number(p.qty) !== 1 ? ` × ${dig(Number(p.qty))}` : "";
    const pn = p.part_number?.trim() ? ` (${T.partNo} ${p.part_number.trim()})` : "";
    return `${dig(i + 1)}) ${p.name.trim()}${qty}${pn}`;
  });
  const chassis = x.includeChassis && x.vehicle.chassis_no ? [T.chassis.replace("{chassis}", x.vehicle.chassis_no)] : [];
  const phone = x.garagePhone?.trim() ? x.garagePhone.trim() : "";
  const outro = T.outro.replace("{garage}", x.garage.trim()).replace("{phone}", phone).replace(/,\s*$/, "").trim();
  return [T.intro.replace("{vehicle}", vehicle), ...chassis, ...lines, outro].join("\n");
}
