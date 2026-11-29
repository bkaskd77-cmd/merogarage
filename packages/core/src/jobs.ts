import { z } from "zod";
import { toAsciiDigits } from "./digits";
import { rupeesToPaisa, type Paisa } from "./money";
import type { Role } from "./roles";

/**
 * Job cards (Step 3). Status rules and money maths here MUST match the database triggers
 * in supabase/migrations/…_jobs.sql (tested on both sides).
 */

export const JOB_STATUSES = ["received", "working", "waiting_parts", "ready", "delivered", "cancelled"] as const;
export type JobStatus = (typeof JOB_STATUSES)[number];
export const OPEN_STATUSES = ["received", "working", "waiting_parts", "ready"] as const satisfies readonly JobStatus[];
export const isOpenStatus = (s: JobStatus): boolean => (OPEN_STATUSES as readonly JobStatus[]).includes(s);

const BOSS: readonly Role[] = ["owner", "manager"];

/**
 * - open → another open status or delivered: any staff
 * - open → cancelled: owner/manager
 * - delivered/cancelled → ready (reopen): owner/manager
 */
export function canMoveJob(from: JobStatus, to: JobStatus, role: Role): boolean {
  if (from === to) return false;
  if (isOpenStatus(from)) {
    if (to === "cancelled") return BOSS.includes(role);
    return true;
  }
  return to === "ready" && BOSS.includes(role);
}

/** The status the big button moves to. */
export function nextStatus(from: JobStatus): JobStatus | null {
  switch (from) {
    case "received":
      return "working";
    case "working":
      return "ready";
    case "waiting_parts":
      return "working";
    case "ready":
      return "delivered";
    default:
      return null;
  }
}

export const LINE_KINDS = ["labour", "part", "other"] as const;
export type LineKind = (typeof LINE_KINDS)[number];
export const MAX_QTY = 9999.99;
export const MAX_UNIT_PRICE_PAISA = 1_000_000_000; // Rs 1 crore

/** "1.5" / "१.५" → 1.5. More than 0, at most 9999.99, at most 2 decimals. */
export function parseQty(input: string): number | null {
  const t = toAsciiDigits(input ?? "").trim();
  if (!/^\d{1,4}(\.\d{1,2})?$/.test(t)) return null;
  const q = Number(t);
  return q > 0 && q <= MAX_QTY ? q : null;
}

/** qty × unit price, rounded half away from zero, in integer maths (same as Postgres round()). */
export function lineTotalPaisa(qty: number, unitPricePaisa: Paisa): Paisa {
  const n = Math.round(qty * 100) * unitPricePaisa; // exact: below 2^53 within the limits above
  const whole = Math.floor(n / 100);
  return n - whole * 100 >= 50 ? whole + 1 : whole;
}

export function jobTotals(lines: ReadonlyArray<{ qty: number; unitPricePaisa: Paisa }>, discountPaisa: Paisa) {
  const subtotal = lines.reduce((sum, l) => sum + lineTotalPaisa(l.qty, l.unitPricePaisa), 0);
  const discount = Math.min(Math.max(discountPaisa, 0), subtotal);
  return { subtotal, discount, total: subtotal - discount };
}

/** Quick complaint chips on the New job screen (labels are in i18n: job.complaints.*). */
export const COMPLAINT_CHIPS = ["servicing", "engine_oil", "brakes", "chain_sprocket", "tyre", "battery", "electrical", "clutch", "noise"] as const;

export const jobLineSchema = z.object({
  kind: z.enum(LINE_KINDS),
  description: z.string().trim().min(1, "line.description").max(120, "line.description"),
  qty: z.string().transform((v, ctx) => {
    const q = parseQty(v);
    if (q === null) {
      ctx.addIssue({ code: "custom", message: "line.qty" });
      return z.NEVER;
    }
    return q;
  }),
  unitPrice: z.string().transform((v, ctx) => {
    const p = rupeesToPaisa(v);
    if (p === null || p > MAX_UNIT_PRICE_PAISA) {
      ctx.addIssue({ code: "custom", message: "line.price" });
      return z.NEVER;
    }
    return p;
  }),
}).transform(({ unitPrice, ...rest }) => ({ ...rest, unitPricePaisa: unitPrice }));
export type JobLineInput = z.infer<typeof jobLineSchema>;

const optionalInt = (max: number) =>
  z
    .union([z.string(), z.number()])
    .optional()
    .transform((v, ctx) => {
      if (v === undefined || v === "") return undefined;
      const n = typeof v === "number" ? v : Number(toAsciiDigits(v).trim());
      if (!Number.isInteger(n) || n < 0 || n > max) {
        ctx.addIssue({ code: "custom", message: "job.odometer" });
        return z.NEVER;
      }
      return n;
    });

export const newJobSchema = z.object({
  assetId: z.uuid(),
  customerId: z.uuid(),
  complaint: z.string().trim().min(1, "job.complaint").max(500, "job.complaint"),
  odometerKm: optionalInt(2_000_000),
  promisedAt: z.iso.datetime({ offset: true }).optional(),
  assignedTo: z.uuid().optional(),
  notes: z.string().trim().max(1000).optional(),
});
export type NewJobInput = z.infer<typeof newJobSchema>;
