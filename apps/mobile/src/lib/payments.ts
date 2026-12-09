import type { AgeBucket, BalanceConfirmation, ClaimMethod, PayDetailsInput, PaymentInput, PaymentMethod } from "@garage/core";
import { supabase } from "./supabase";
import { cached } from "./net";

/** Payments and udharo. We only RECORD payments; the database enforces every rule. */

async function getMechanicsTakePaymentsLive(orgId: string): Promise<boolean> {
  const { data, error } = await supabase.from("organizations").select("mechanics_take_payments").eq("id", orgId).maybeSingle();
  if (error) throw error;
  return !!data?.mechanics_take_payments;
}

/** Owner only (the database refuses everyone else). */
export async function setMechanicsTakePayments(orgId: string, value: boolean) {
  const { error } = await supabase.from("organizations").update({ mechanics_take_payments: value }).eq("id", orgId);
  if (error) throw error;
}

export type Payment = {
  id: string;
  amount_paisa: number;
  method: PaymentMethod;
  note: string | null;
  received_at: string;
  voided_at: string | null;
  void_reason: string | null;
};

async function listJobPaymentsLive(jobId: string): Promise<Payment[]> {
  const { data, error } = await supabase
    .from("payments")
    .select("id, amount_paisa, method, note, received_at, voided_at, void_reason")
    .eq("job_id", jobId)
    .order("received_at", { ascending: false })
    .range(0, 49);
  if (error) throw error;
  return (data ?? []) as Payment[];
}

export async function recordPayment(job: { id: string; org_id: string }, input: PaymentInput) {
  const { error } = await supabase
    .from("payments")
    .insert({ org_id: job.org_id, job_id: job.id, amount_paisa: input.amountPaisa, method: input.method, note: input.note ?? null });
  if (error) throw error;
}

export async function voidPayment(paymentId: string, reason: string) {
  const { error } = await supabase.rpc("void_payment", { p_payment: paymentId, p_reason: reason });
  if (error) throw error;
}

export type DueRow = {
  customer_id: string;
  customer_name: string;
  customer_phone: string;
  due_paisa: number;
  jobs_count: number;
  oldest_delivered_at: string;
  // Garage depth (optional: an older database leaves them out).
  confirmed_paisa?: number;
  unconfirmed_jobs?: number;
  pay_by?: string | null;
  pay_by_passed?: boolean;
};

/** Udharo now by age since delivery (always four groups, per job). */
export type AgeingRow = { bucket: AgeBucket; jobs: number; customers: number; due_paisa: number; confirmed_paisa: number };

async function duesAgeingLive(orgId: string): Promise<AgeingRow[]> {
  const { data, error } = await supabase.rpc("dues_ageing", { p_org: orgId });
  if (error) throw error;
  return (data ?? []) as AgeingRow[];
}

/** The job's receipt and its newest confirmations; the screen picks the one that still counts (confirmationCovers). */
export type JobConfirmations = { receipt_doc_id: string | null; rows: BalanceConfirmation[] };

async function jobConfirmationsLive(jobId: string): Promise<JobConfirmations> {
  const [job, rows] = await Promise.all([
    supabase.from("jobs").select("receipt_doc_id").eq("id", jobId).maybeSingle(),
    supabase
      .from("balance_confirmations")
      .select("amount_paisa, pay_by, confirmed_at, document_id")
      .eq("job_id", jobId)
      .order("confirmed_at", { ascending: false })
      .range(0, 9),
  ]);
  if (job.error) throw job.error;
  if (rows.error) throw rows.error;
  return { receipt_doc_id: (job.data?.receipt_doc_id as string | null | undefined) ?? null, rows: (rows.data ?? []) as BalanceConfirmation[] };
}

export const DUES_PAGE = 20;

async function listDuesLive(orgId: string, offset: number): Promise<DueRow[]> {
  const { data, error } = await supabase.rpc("list_dues", { p_org: orgId, p_limit: DUES_PAGE, p_offset: offset });
  if (error) throw error;
  return (data ?? []) as DueRow[];
}

async function duesTotalLive(orgId: string): Promise<{ customers: number; due_paisa: number }> {
  const { data, error } = await supabase.rpc("dues_total", { p_org: orgId });
  if (error) throw error;
  const row = (data as Array<{ customers: number; due_paisa: number }> | null)?.[0];
  return row ?? { customers: 0, due_paisa: 0 };
}

export type CustomerDueJob = { id: string; number: number; balance_paisa: number; delivered_at: string };

/** A customer's delivered jobs that still have a balance (their udharo). */
async function customerDueJobsLive(customerId: string): Promise<CustomerDueJob[]> {
  const { data, error } = await supabase
    .from("jobs")
    .select("id, number, balance_paisa, delivered_at")
    .eq("customer_id", customerId)
    .eq("status", "delivered")
    .gt("balance_paisa", 0)
    .order("delivered_at")
    .range(0, 49);
  if (error) throw error;
  return (data ?? []) as CustomerDueJob[];
}

// Read through the phone's saved copy (offline: last saved answer).
export const getMechanicsTakePayments = (orgId: string): Promise<boolean> => cached(`org.mechpay:${orgId}`, () => getMechanicsTakePaymentsLive(orgId));
export const listJobPayments = (jobId: string): Promise<Payment[]> => cached(`job.payments:${jobId}`, () => listJobPaymentsLive(jobId));
export const listDues = (orgId: string, offset: number): Promise<DueRow[]> => cached(`dues:${orgId}:${offset}`, () => listDuesLive(orgId, offset));
export const duesTotal = (orgId: string): Promise<{ customers: number; due_paisa: number }> => cached(`dues.total:${orgId}`, () => duesTotalLive(orgId));
export const duesAgeing = (orgId: string): Promise<AgeingRow[]> => cached(`dues.ageing:${orgId}`, () => duesAgeingLive(orgId));
export const jobConfirmations = (jobId: string): Promise<JobConfirmations> => cached(`job.confirm:${jobId}`, () => jobConfirmationsLive(jobId));
export const customerDueJobs = (customerId: string): Promise<CustomerDueJob[]> => cached(`customer.dues:${customerId}`, () => customerDueJobsLive(customerId));

// ---------------------------------------------------------------- pay before pickup (9 Dec 2026)

/** The garage's own eSewa / Khalti / bank details (shown to its customers on the link page). */
export type PayDetails = {
  esewa_id: string | null;
  khalti_id: string | null;
  bank_name: string | null;
  bank_account_name: string | null;
  bank_account_number: string | null;
  note: string | null;
};

async function getPayDetailsLive(orgId: string): Promise<PayDetails | null> {
  const { data, error } = await supabase
    .from("org_pay_details")
    .select("esewa_id, khalti_id, bank_name, bank_account_name, bank_account_number, note")
    .eq("org_id", orgId)
    .maybeSingle();
  if (error) throw error;
  return (data as PayDetails | null) ?? null;
}

/** Owner only (the database refuses everyone else). All empty removes the details. */
export async function setPayDetails(orgId: string, d: PayDetailsInput) {
  const { error } = await supabase.rpc("set_pay_details", {
    p_org: orgId,
    p_esewa: d.esewa,
    p_khalti: d.khalti,
    p_bank_name: d.bankName,
    p_bank_account_name: d.accountName,
    p_bank_account_number: d.accountNumber,
    p_note: d.note,
  });
  if (error) throw error;
}

/** A customer's "I have paid" from the link page: a message, never a payment. */
export type PaymentClaim = {
  id: string;
  job_id: string;
  job_number: number;
  plate: string;
  customer_name: string;
  amount_paisa: number;
  method: ClaimMethod;
  claimed_at: string;
  balance_paisa: number;
};

async function listPaymentClaimsLive(orgId: string): Promise<PaymentClaim[]> {
  const { data, error } = await supabase.rpc("list_payment_claims", { p_org: orgId });
  if (error) throw error;
  return (data ?? []) as PaymentClaim[];
}

/** Received: records the payment (amount and method as the garage checked them); no input = already recorded.
 *  Not received: nothing is recorded; the customer's link page says so. */
export async function resolvePaymentClaim(claimId: string, received: boolean, input?: PaymentInput) {
  const { error } = await supabase.rpc("resolve_payment_claim", {
    p_claim: claimId,
    p_received: received,
    p_amount_paisa: input?.amountPaisa ?? null,
    p_method: input?.method ?? null,
    p_note: input?.note ?? null,
  });
  if (error) throw error;
}

export const getPayDetails = (orgId: string): Promise<PayDetails | null> => cached(`org.paydetails:${orgId}`, () => getPayDetailsLive(orgId));
export const listPaymentClaims = (orgId: string): Promise<PaymentClaim[]> => cached(`claims:${orgId}`, () => listPaymentClaimsLive(orgId));

// ---------------------------------------------------------------- the garage's udharo days (9 Dec 2026)

async function getUdharoDaysLive(orgId: string): Promise<number[]> {
  const { data, error } = await supabase.from("organizations").select("udharo_days").eq("id", orgId).maybeSingle();
  if (error) throw error;
  return ((data?.udharo_days as number[] | null) ?? []).map(Number);
}

/** The day choices the customer gets on the receipt link ("I will pay within N days"). */
export const getUdharoDays = (orgId: string): Promise<number[]> => cached(`org.udharodays:${orgId}`, () => getUdharoDaysLive(orgId));

/** Owner only (the database refuses everyone else, checks 1–90 days and at most 3 choices, and audits it). */
export async function setUdharoDays(orgId: string, days: number[]): Promise<void> {
  const { error } = await supabase.rpc("set_udharo_days", { p_org: orgId, p_days: days });
  if (error) throw error;
}
