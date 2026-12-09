import { z } from "zod";
import type { PaymentMethod } from "./payments";

/**
 * Pay before pickup (9 Dec 2026). The garage's OWN eSewa / Khalti / bank details, shown to its customers on the link
 * page; the customer's "I have paid" is a message, never a payment. MeroGarage never receives the money (rule 8).
 * Limits MUST match the database (…_pay_before_pickup.sql).
 */

export const CLAIM_METHODS = ["esewa", "khalti", "bank"] as const;
export type ClaimMethod = (typeof CLAIM_METHODS)[number];

/** How a confirmed claim is recorded: wallets as QR/wallet, bank as bank. */
export function claimPaymentMethod(method: ClaimMethod): PaymentMethod {
  return method === "bank" ? "bank" : "qr";
}

const opt = (min: number, max: number, key: string) =>
  z
    .string()
    .trim()
    .transform((v) => v.replace(/\s+/g, " "))
    .refine((v) => v === "" || (v.length >= min && v.length <= max), key);

export const payDetailsSchema = z
  .object({
    esewa: opt(3, 60, "payDetails.esewa"),
    khalti: opt(3, 60, "payDetails.khalti"),
    bankName: opt(2, 80, "payDetails.bankName"),
    accountName: opt(2, 80, "payDetails.accountName"),
    accountNumber: opt(4, 30, "payDetails.accountNumber").refine((v) => v === "" || /^[0-9A-Za-z -]+$/.test(v), "payDetails.accountNumber"),
    note: opt(0, 200, "payDetails.note"),
  })
  .superRefine((d, ctx) => {
    // A bank needs its name and the account number together; an account name alone is not enough.
    if ((d.bankName === "") !== (d.accountNumber === "") || (d.accountName !== "" && d.accountNumber === "")) {
      ctx.addIssue({ code: "custom", message: "payDetails.bank", path: ["accountNumber"] });
    }
  });
export type PayDetailsInput = z.infer<typeof payDetailsSchema>;

/** Nothing set: the link page shows no pay details. */
export const payDetailsEmpty = (d: PayDetailsInput) => !d.esewa && !d.khalti && !d.accountNumber;
