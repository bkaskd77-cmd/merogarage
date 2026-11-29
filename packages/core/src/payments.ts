import { z } from "zod";
import { rupeesToPaisa } from "./money";
import type { Role } from "./roles";

/**
 * Payments and udharo (Step 4). We only RECORD payments; no money moves through MeroGarage (rule 8).
 * Permission and limits here MUST match the database triggers (…_payments.sql).
 */

export const PAYMENT_METHODS = ["cash", "qr", "bank"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];
export const MAX_PAYMENT_PAISA = 100_000_000_000; // Rs 1 arab: far above any real job

/** Owner, manager and cashier always; mechanics only if the owner switched the garage setting on. */
export function canRecordPayment(role: Role, mechanicsTakePayments: boolean): boolean {
  if (role === "owner" || role === "manager" || role === "cashier") return true;
  return role === "mechanic" && mechanicsTakePayments;
}

export const paymentSchema = z
  .object({
    amount: z.string().transform((v, ctx) => {
      const p = rupeesToPaisa(v);
      if (p === null || p <= 0 || p > MAX_PAYMENT_PAISA) {
        ctx.addIssue({ code: "custom", message: "payment.amount" });
        return z.NEVER;
      }
      return p;
    }),
    method: z.enum(PAYMENT_METHODS),
    note: z.string().trim().max(200).optional(),
  })
  .transform(({ amount, note, ...rest }) => ({ ...rest, amountPaisa: amount, ...(note ? { note } : {}) }));
export type PaymentInput = z.infer<typeof paymentSchema>;

export const voidSchema = z.object({ reason: z.string().trim().min(3, "payment.void_reason").max(200, "payment.void_reason") });

/** Whole days since delivery (0 when not delivered or delivered today). */
export function daysOverdue(deliveredAt: string | null, now: Date = new Date()): number {
  if (!deliveredAt) return 0;
  return Math.max(0, Math.floor((now.getTime() - Date.parse(deliveredAt)) / 86_400_000));
}
