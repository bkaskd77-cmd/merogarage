import { DEFAULT_SERVICE_DAYS, type ReminderKind, type SendChannel, type ServiceDays, type VehicleDateKind } from "@garage/core";
import { supabase } from "./supabase";
import { cached } from "./net";
import { mapped } from "./queue";

/** Reminders (Step 5). Free now: the garage sends from its own phone. The database enforces every rule. */

export type ReminderRow = {
  id: string;
  kind: ReminderKind;
  due_on: string;
  remind_on: string;
  note: string | null;
  asset_id: string;
  identifier_key: string;
  customer_id: string;
  customer_name: string;
  customer_phone: string;
};

export const REMINDERS_PAGE = 50;

async function listRemindersLive(orgId: string, offset = 0): Promise<ReminderRow[]> {
  const { data, error } = await supabase.rpc("list_reminders", { p_org: orgId, p_limit: REMINDERS_PAGE, p_offset: offset });
  if (error) throw error;
  return (data ?? []) as ReminderRow[];
}

async function remindersDueCountLive(orgId: string): Promise<number> {
  const { data, error } = await supabase.rpc("reminders_due_count", { p_org: orgId });
  if (error) throw error;
  return (data as number | null) ?? 0;
}

async function reminderStatsLive(orgId: string): Promise<{ sent: number; came_back: number }> {
  const { data, error } = await supabase.rpc("reminder_stats", { p_org: orgId, p_days: 30 });
  if (error) throw error;
  const row = (data as Array<{ sent: number; came_back: number }> | null)?.[0];
  return row ?? { sent: 0, came_back: 0 };
}

export async function markReminder(id: string, action: "sent" | "snooze" | "skip", channel?: SendChannel) {
  const { error } = await supabase.rpc("mark_reminder", { p_reminder: id, p_action: action, p_channel: channel ?? null });
  if (error) throw error;
}

/** The garage's name and phone, for the message. */
async function getGarageContactLive(orgId: string): Promise<{ name: string; phone: string }> {
  const { data, error } = await supabase.from("organizations").select("name, phone").eq("id", orgId).single();
  if (error) throw error;
  return data as { name: string; phone: string };
}

async function getServiceDaysLive(orgId: string): Promise<ServiceDays> {
  const { data, error } = await supabase.from("reminder_settings").select("service_days").eq("org_id", orgId).maybeSingle();
  if (error) throw error;
  return { ...DEFAULT_SERVICE_DAYS, ...((data?.service_days as Partial<ServiceDays> | undefined) ?? {}) };
}

/** Owner/manager only (the database refuses everyone else). */
export async function saveServiceDays(orgId: string, days: ServiceDays) {
  const { error } = await supabase.rpc("set_reminder_settings", { p_org: orgId, p_service_days: days });
  if (error) throw error;
}

export type VehicleReminder = { id: string; kind: ReminderKind; due_on: string; remind_on: string; note: string | null };

async function listVehicleRemindersLive(assetId: string): Promise<VehicleReminder[]> {
  const { data, error } = await supabase
    .from("reminders")
    .select("id, kind, due_on, remind_on, note")
    .eq("asset_id", assetId)
    .eq("status", "scheduled")
    .order("due_on")
    .range(0, 19);
  if (error) throw error;
  return (data ?? []) as VehicleReminder[];
}

/** Next service reminder in N days from today, or removed (null). */
export async function setServiceReminder(assetId: string, days: number | null) {
  const { error } = await supabase.rpc("set_service_reminder", { p_asset: assetId, p_days: days });
  if (error) throw error;
}

async function getVehicleConsentLive(customerId: string): Promise<boolean> {
  const { data, error } = await supabase
    .from("consents")
    .select("id")
    .eq("customer_id", customerId)
    .eq("scope", "reminders")
    .is("revoked_at", null)
    .limit(1);
  if (error) throw error;
  return (data ?? []).length > 0;
}

/** Bluebook/insurance date on the vehicle (null removes it). The server schedules the reminder 7 days before. */
export async function setVehicleDate(assetId: string, kind: VehicleDateKind, date: string | null) {
  const { error } = await supabase.rpc("set_vehicle_date", { p_asset: assetId, p_kind: kind, p_date: date });
  if (error) throw error;
}

export async function addCustomReminder(orgId: string, assetId: string, dueOn: string, note: string) {
  const { error } = await supabase.from("reminders").insert({ org_id: orgId, asset_id: assetId, kind: "custom", due_on: dueOn, note });
  if (error) throw error;
}

// Read through the phone's saved copy (offline: last saved answer).
export const listReminders = (orgId: string, offset = 0): Promise<ReminderRow[]> => cached(`reminders:${orgId}:${offset}`, () => listRemindersLive(orgId, offset));
export const remindersDueCount = (orgId: string): Promise<number> => cached(`reminders.count:${orgId}`, () => remindersDueCountLive(orgId));
export const reminderStats = (orgId: string): Promise<{ sent: number; came_back: number }> => cached(`reminders.stats:${orgId}`, () => reminderStatsLive(orgId));
export const getGarageContact = (orgId: string): Promise<{ name: string; phone: string }> => cached(`org.contact:${orgId}`, () => getGarageContactLive(orgId));
export const getServiceDays = (orgId: string): Promise<ServiceDays> => cached(`reminders.days:${orgId}`, () => getServiceDaysLive(orgId));
export const listVehicleReminders = (assetId: string): Promise<VehicleReminder[]> =>
  cached(`vehicle.reminders:${mapped(assetId)}`, () => listVehicleRemindersLive(mapped(assetId)));
export const getVehicleConsent = (customerId: string): Promise<boolean> => cached(`customer.consent:${customerId}`, () => getVehicleConsentLive(customerId));
