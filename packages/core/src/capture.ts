import { z } from "zod";
import { toAsciiDigits } from "./digits";

/**
 * Foundations Part 2: structured capture on jobs and vehicles (spec: docs/specs/foundations.md).
 * The database checks the same rules (private.chassis_key, battery_readings, job_lines checks).
 */

// ---------------------------------------------------------------- F4 chassis number
/**
 * Chassis number (VIN or older frame number) → stored form: Devanagari digits to ASCII, spaces . / - removed,
 * upper case, 6–20 letters/digits. Null when it can't be one. MUST match private.chassis_key in SQL.
 */
export function chassisKey(raw: string): string | null {
  const k = toAsciiDigits(raw ?? "").replace(/[\s./-]/g, "");
  return /^[A-Za-z0-9]{6,20}$/.test(k) ? k.toUpperCase() : null;
}

export const chassisSchema = z.string().transform((v, ctx) => {
  const k = chassisKey(v);
  if (!k) {
    ctx.addIssue({ code: "custom", message: "vehicle.chassis" });
    return z.NEVER;
  }
  return k;
});

// ---------------------------------------------------------------- F6 battery health (EVs and hybrids)
export const BATTERY_METHODS = ["vehicle_display", "bms_app", "tester"] as const;
export type BatteryMethod = (typeof BATTERY_METHODS)[number];
export const MAX_BATTERY_READINGS_PER_JOB = 5;

/** Only vehicles with a drive battery get a battery health question. */
export const hasDriveBattery = (fuel: string | null | undefined) => fuel === "electric" || fuel === "hybrid";

export const batteryReadingSchema = z.object({
  /** State of health in whole percent, 1–100 ("92", "९२", "92 %"). */
  sohPct: z.string().transform((v, ctx) => {
    const t = toAsciiDigits(v ?? "").replace(/%/g, "").trim();
    const n = Number(t);
    if (!/^\d{1,3}$/.test(t) || n < 1 || n > 100) {
      ctx.addIssue({ code: "custom", message: "battery.soh" });
      return z.NEVER;
    }
    return n;
  }),
  method: z.enum(BATTERY_METHODS, { error: "battery.method" }),
  device: z
    .string()
    .trim()
    .max(60, "battery.device")
    .optional()
    .transform((v) => v || undefined),
});
export type BatteryReadingInput = z.infer<typeof batteryReadingSchema>;

// ---------------------------------------------------------------- F6 part source on part lines
export const PART_SOURCES = ["genuine_dealer", "local_seller", "customer_brought", "used", "unknown"] as const;
export type PartSource = (typeof PART_SOURCES)[number];
/** Sources where the seller's name is worth noting. */
export const sourceHasSeller = (s: PartSource | null | undefined) => s === "genuine_dealer" || s === "local_seller" || s === "used";

// ---------------------------------------------------------------- delivery check (asked, can be skipped)
export type DeliveryCheck = "after_photo" | "battery";

/** What is still missing when a job is delivered. Only a gentle question: delivery is never blocked. */
export function deliveryChecks(x: { fuel: string | null | undefined; hasAfterPhoto: boolean; hasBatteryReading: boolean }): DeliveryCheck[] {
  const out: DeliveryCheck[] = [];
  if (!x.hasAfterPhoto) out.push("after_photo");
  if (hasDriveBattery(x.fuel) && !x.hasBatteryReading) out.push("battery");
  return out;
}
