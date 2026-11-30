import { z } from "zod";
import { chassisSchema } from "./capture";
import { parseNepalMobile } from "./phone";
import { plateKey } from "./plate";
import { ROLES } from "./roles";

const trimmed = (min: number, max: number) => z.string().trim().min(min).max(max);

export const nepalMobileSchema = z
  .string()
  .transform((v, ctx) => {
    const r = parseNepalMobile(v);
    if (!r.ok) {
      ctx.addIssue({ code: "custom", message: r.reason === "empty" ? "phone.required" : "phone.invalid" });
      return z.NEVER;
    }
    return r.e164;
  });

/** Input for creating a garage (validated in the app AND again in the database function). */
export const createGarageSchema = z.object({
  name: trimmed(2, 80),
  phone: nepalMobileSchema,
  district: trimmed(2, 40).optional(),
  municipality: trimmed(2, 60).optional(),
  ward: z.coerce.number().int().min(1).max(40).optional(),
  address: trimmed(0, 120).optional(),
});
export type CreateGarageInput = z.infer<typeof createGarageSchema>;

export const inviteMemberSchema = z.object({
  phone: nepalMobileSchema,
  role: z.enum(ROLES).refine((r) => r !== "owner", { message: "role.owner_not_invitable" }),
  displayName: trimmed(1, 60).optional(),
});
export type InviteMemberInput = z.infer<typeof inviteMemberSchema>;

// ---------------------------------------------------------------- Step 2: customers & vehicles
export const VEHICLE_KINDS = ["two_wheeler", "car", "other"] as const;
export type VehicleKind = (typeof VEHICLE_KINDS)[number];
export const FUELS = ["petrol", "electric", "diesel", "hybrid"] as const;
export type Fuel = (typeof FUELS)[number];
/** Quick picks on the New vehicle screen; "Other" lets staff type any make. */
export const COMMON_MAKES = ["Honda", "Bajaj", "Yamaha", "TVS", "Hero", "Suzuki", "Royal Enfield", "KTM", "Yatri", "NIU"] as const;

/** Plate as typed → { raw, key }. The database recomputes the key; this is for instant feedback. */
export const plateSchema = z.string().transform((v, ctx) => {
  const raw = v.trim();
  const key = raw.length >= 2 && raw.length <= 40 ? plateKey(raw) : null;
  if (!key) {
    ctx.addIssue({ code: "custom", message: "plate.invalid" });
    return z.NEVER;
  }
  return { raw, key };
});

/** AD calendar date "YYYY-MM-DD" (shown to people in BS). */
export const isoDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

/** Vehicle fields stored in assets.attributes. Must match the check in the database trigger. */
export const vehicleAttributesSchema = z.strictObject({
  kind: z.enum(VEHICLE_KINDS),
  fuel: z.enum(FUELS),
  make: trimmed(1, 40).optional(),
  model: trimmed(1, 60).optional(),
  /** Reminder dates (Step 5): when the bluebook renewal / insurance ends. */
  bluebook_expiry: isoDateSchema.optional(),
  insurance_expiry: isoDateSchema.optional(),
  /** Foundations F4: chassis number (stored form, see chassisKey). Optional. */
  chassis_no: chassisSchema.optional(),
});
export type VehicleAttributes = z.infer<typeof vehicleAttributesSchema>;

const customerName = z.string().trim().min(1, "customer_name.required").max(80, "customer_name.too_long");

export const customerSchema = z.object({
  name: customerName,
  phone: nepalMobileSchema,
  notes: trimmed(0, 500).optional(),
});
export type CustomerInput = z.infer<typeof customerSchema>;

/** New vehicle screen: plate + phone + name are required (owner decision, 29 Nov 2026). */
export const addVehicleSchema = z.object({
  plate: plateSchema,
  vehicle: vehicleAttributesSchema,
  customer: z.object({ name: customerName, phone: nepalMobileSchema }),
  reminderConsent: z.boolean(),
});
export type AddVehicleInput = z.infer<typeof addVehicleSchema>;
