import type { PaymentInput, PaymentMethod } from "@garage/core";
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
};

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
export const customerDueJobs = (customerId: string): Promise<CustomerDueJob[]> => cached(`customer.dues:${customerId}`, () => customerDueJobsLive(customerId));
