import { z } from "zod";
import { parseNepalMobile } from "./phone";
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
