import type { PaymentInput, PaymentMethod, PurchaseInput, SellerEditInput, SellerSells } from "@garage/core";
import { cached } from "./net";
import { supabase } from "./supabase";

/**
 * Parts desk, Part B1: the seller book, what the garage paid for parts, and what it owes each seller. We only RECORD:
 * money goes straight from garage to seller. Money rows are for owner, manager and cashier (the database enforces it;
 * a mechanic simply gets nothing back). Changes need internet; reading works offline from the saved copy.
 */

export type SellerFull = { id: string; name: string; phone: string | null; area: string | null; notes: string | null; sells: SellerSells[] };
const SELLER_COLS = "id, name, phone, area, notes, sells";

async function listSellerBookLive(orgId: string): Promise<SellerFull[]> {
  const { data, error } = await supabase.from("part_sellers").select(SELLER_COLS).eq("org_id", orgId).order("name").range(0, 199);
  if (error) throw error;
  return (data ?? []) as SellerFull[];
}
export const listSellerBook = (orgId: string): Promise<SellerFull[]> => cached(`sellers.book:${orgId}`, () => listSellerBookLive(orgId));

async function getSellerLive(id: string): Promise<SellerFull | null> {
  const { data, error } = await supabase.from("part_sellers").select(SELLER_COLS).eq("id", id).maybeSingle();
  if (error) throw error;
  return (data as SellerFull | null) ?? null;
}
export const getSeller = (id: string): Promise<SellerFull | null> => cached(`seller:${id}`, () => getSellerLive(id));

export async function updateSeller(id: string, s: SellerEditInput) {
  const { error } = await supabase.rpc("update_part_seller", {
    p_seller: id,
    p_name: s.name,
    p_phone: s.phone ?? null,
    p_area: s.area ?? null,
    p_notes: s.notes ?? null,
    p_sells: s.sells,
  });
  if (error) throw error;
}

// ---------------------------------------------------------------- dues
export type SellerDue = { seller_id: string; name: string; phone: string | null; due_paisa: number; oldest_unpaid_on: string };
export const SELLER_DUES_PAGE = 30;

async function listSellerDuesLive(orgId: string, offset: number): Promise<SellerDue[]> {
  const { data, error } = await supabase.rpc("list_seller_dues", { p_org: orgId, p_offset: offset });
  if (error) throw error;
  return (data ?? []) as SellerDue[];
}
export const listSellerDues = (orgId: string, offset = 0): Promise<SellerDue[]> =>
  cached(`sellers.dues:${orgId}:${offset}`, () => listSellerDuesLive(orgId, offset));

async function sellerDuesTotalLive(orgId: string): Promise<{ sellers: number; due_paisa: number }> {
  const { data, error } = await supabase.rpc("seller_dues_total", { p_org: orgId });
  if (error) throw error;
  return (data as Array<{ sellers: number; due_paisa: number }> | null)?.[0] ?? { sellers: 0, due_paisa: 0 };
}
export const sellerDuesTotal = (orgId: string) => cached(`sellers.total:${orgId}`, () => sellerDuesTotalLive(orgId));

async function sellerBalanceLive(sellerId: string): Promise<number> {
  const { data, error } = await supabase.rpc("seller_balance", { p_seller: sellerId });
  if (error) throw error;
  return Number(data ?? 0);
}
export const sellerBalance = (sellerId: string): Promise<number> => cached(`seller.balance:${sellerId}`, () => sellerBalanceLive(sellerId));

export type LedgerRow = {
  kind: "purchase" | "payment";
  id: string;
  on_date: string;
  created_at: string;
  description: string | null;
  qty: number | null;
  amount_paisa: number;
  paid_now_paisa: number | null;
  method: PaymentMethod | null;
  job_id: string | null;
  job_number: number | null;
  voided: boolean;
  void_reason: string | null;
};
export const LEDGER_PAGE = 30;

async function sellerLedgerLive(sellerId: string, offset: number): Promise<LedgerRow[]> {
  const { data, error } = await supabase.rpc("seller_ledger", { p_seller: sellerId, p_offset: offset });
  if (error) throw error;
  return ((data ?? []) as LedgerRow[]).map((r) => ({ ...r, qty: r.qty == null ? null : Number(r.qty) }));
}
export const sellerLedger = (sellerId: string, offset = 0): Promise<LedgerRow[]> =>
  cached(`seller.ledger:${sellerId}:${offset}`, () => sellerLedgerLive(sellerId, offset));

// ---------------------------------------------------------------- writing
/** What the garage paid a seller; partId ties it to a job's part (the database copies the job). */
export async function addPurchase(orgId: string, sellerId: string, partId: string | null, p: PurchaseInput) {
  const { error } = await supabase.from("part_purchases").insert({
    org_id: orgId,
    seller_id: sellerId,
    part_id: partId,
    description: p.description,
    qty: p.qty,
    cost_paisa: p.costPaisa,
    paid_now_paisa: p.paidNowPaisa,
    method: p.method,
    bought_on: p.boughtOn,
  });
  if (error) throw error;
}

/** A payment to a seller (never more than is owed; the database checks). */
export async function paySeller(orgId: string, sellerId: string, p: PaymentInput) {
  const { error } = await supabase
    .from("seller_payments")
    .insert({ org_id: orgId, seller_id: sellerId, amount_paisa: p.amountPaisa, method: p.method, note: p.note ?? null });
  if (error) throw error;
}

/** Owner/manager: cancel a purchase or a payment, with a reason. Nothing is deleted. */
export async function voidSellerEntry(kind: "purchase" | "payment", id: string, reason: string) {
  const { error } = await supabase.rpc("void_seller_entry", { p_kind: kind, p_id: id, p_reason: reason });
  if (error) throw error;
}

/** A job's part costs (part id → what was paid). Empty for a mechanic. */
async function jobPartCostsLive(jobId: string): Promise<Record<string, number>> {
  const { data, error } = await supabase
    .from("part_purchases")
    .select("part_id, cost_paisa")
    .eq("job_id", jobId)
    .is("voided_at", null)
    .not("part_id", "is", null)
    .range(0, 49);
  if (error) throw error;
  return Object.fromEntries((data ?? []).map((r) => [r.part_id as string, Number(r.cost_paisa)]));
}
export const jobPartCosts = (jobId: string) => cached(`job.costs:${jobId}`, () => jobPartCostsLive(jobId));
