import { z } from "zod";
import { rupeesToPaisa } from "./money";
import { partSellerSchema } from "./parts";
import { MAX_PAYMENT_PAISA, PAYMENT_METHODS } from "./payments";
import { addDays, nepalToday } from "./reminders";
import type { Role } from "./roles";
import { isoDateSchema } from "./schemas";

/**
 * Parts desk, Part B1 (docs/specs/parts-desk.md): the garage's seller book, what it paid for parts, and what it
 * still owes each seller. Only recorded: money goes directly from garage to seller, never through MeroGarage.
 * Costs are for owner, manager and cashier only (the database enforces it). Must match migration 032.
 */

/** Who sees what the garage paid for parts and what it owes sellers (UI hint; RLS is the gatekeeper). */
export const canSeeCosts = (role: Role): boolean => role === "owner" || role === "manager" || role === "cashier";

/** What a seller sells, to find the right sellers to ask. */
export const SELLER_SELLS = ["two_wheeler", "car", "ev"] as const;
export type SellerSells = (typeof SELLER_SELLS)[number];

const optionalText = (max: number, key: string) =>
  z
    .string()
    .trim()
    .max(max, key)
    .optional()
    .transform((v) => v || undefined);

/** Editing a seller in the garage's own seller book. */
export const sellerEditSchema = partSellerSchema.extend({
  area: optionalText(60, "seller.area"),
  notes: optionalText(200, "seller.notes"),
  sells: z.array(z.enum(SELLER_SELLS)).max(SELLER_SELLS.length).default([]),
});
export type SellerEditInput = z.infer<typeof sellerEditSchema>;

/** Paid in full now, all on credit, or part now and the rest on credit. */
export const PAID_HOW = ["full", "credit", "part"] as const;
export type PaidHow = (typeof PAID_HOW)[number];

/** A purchase may be entered late (up to 60 days back), never in the future. */
export const PURCHASE_BACKDATE_DAYS = 60;
export function purchaseDateOk(isoDate: string, now: Date = new Date()): boolean {
  const today = nepalToday(now);
  return isoDate <= today && isoDate >= addDays(today, -PURCHASE_BACKDATE_DAYS);
}

const rupees = (key: string) =>
  z.string().transform((v, ctx) => {
    const p = rupeesToPaisa(v);
    if (p === null || p <= 0 || p > MAX_PAYMENT_PAISA) {
      ctx.addIssue({ code: "custom", message: key });
      return z.NEVER;
    }
    return p;
  });

/** What the garage paid a seller for a part (the total for the quantity) and how much of it is still owed. */
export const purchaseSchema = z
  .object({
    description: z.string().trim().min(1, "purchase.description").max(120, "purchase.description"),
    qty: z.number().positive("purchase.qty").max(999, "purchase.qty").default(1),
    cost: rupees("purchase.cost"),
    paid: z.enum(PAID_HOW),
    paidNow: z.string().optional(),
    method: z.enum(PAYMENT_METHODS).optional(),
    boughtOn: isoDateSchema,
  })
  .transform((v, ctx) => {
    let paidNowPaisa = v.paid === "full" ? v.cost : 0;
    if (v.paid === "part") {
      const p = rupeesToPaisa(v.paidNow ?? "");
      if (p === null || p <= 0 || p >= v.cost) {
        ctx.addIssue({ code: "custom", message: "purchase.paidNow" });
        return z.NEVER;
      }
      paidNowPaisa = p;
    }
    if (paidNowPaisa > 0 && !v.method) {
      ctx.addIssue({ code: "custom", message: "purchase.method" });
      return z.NEVER;
    }
    return {
      description: v.description,
      qty: v.qty,
      costPaisa: v.cost,
      paidNowPaisa,
      method: paidNowPaisa > 0 ? v.method! : null,
      boughtOn: v.boughtOn,
    };
  });
export type PurchaseInput = z.infer<typeof purchaseSchema>;

/** Owed on one purchase. */
export const purchaseCredit = (p: { cost_paisa: number; paid_now_paisa: number }) => Math.max(0, p.cost_paisa - p.paid_now_paisa);
