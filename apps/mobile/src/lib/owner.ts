import type { ClaimResult, ConsentPurpose, JobStatus, VehicleAttributes } from "@garage/core";
import { cached } from "./net";
import { supabase } from "./supabase";

/**
 * Vehicle owners and consent (Foundations Part 4). The owner side only calls the database functions, which check
 * the signed-in person's own phone; garages' tables are never read directly from here.
 */

export type MyVehicle = { global_vehicle_id: string; plate: string; attributes: Partial<VehicleAttributes>; garages: number; last_job_at: string | null };
export type MyJob = {
  garage: string;
  garage_phone: string;
  number: number;
  status: JobStatus;
  complaint: string;
  odometer_km: number | null;
  created_at: string;
  delivered_at: string | null;
  total_paisa: number;
  balance_paisa: number;
  receipt_fy: number | null;
  receipt_no: number | null;
};
export type MyGarage = { org_id: string; garage: string; shared_until: string | null };
export type MyConsent = {
  id: string;
  kind: "vehicle_history" | "reminders";
  garage: string;
  plate: string | null;
  purpose: ConsentPurpose | null;
  granted_at: string;
  expires_at: string | null;
  withdrawn_at: string | null;
  uses: number | null;
  last_used_at: string | null;
};
export type SharedJob = {
  garage: string;
  done_at: string;
  odometer_km: number | null;
  complaint: string;
  status: JobStatus;
  work: Array<{ kind: string; description: string; qty: number; part_source: string | null }>;
  battery_soh: number | null;
  shared_until: string;
};

async function rpc<T>(name: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw error;
  return data as T;
}

// ---------------------------------------------------------------- owner
export const claimVehicle = (plate: string) => rpc<ClaimResult>("claim_vehicle", { p_plate: plate });
export const removeMyVehicle = (globalId: string) => rpc<void>("remove_my_vehicle", { p_global: globalId });
export const myVehicles = () => cached("owner.vehicles", () => rpc<MyVehicle[]>("my_vehicles"));
export const myVehicleJobs = (globalId: string, offset = 0) =>
  cached(`owner.jobs:${globalId}:${offset}`, () => rpc<MyJob[]>("my_vehicle_jobs", { p_global: globalId, p_limit: 20, p_offset: offset }));
export const myVehicleGarages = (globalId: string) => rpc<MyGarage[]>("my_vehicle_garages", { p_global: globalId });
export const grantHistoryShare = (globalId: string, orgId: string, purpose: ConsentPurpose, days: number) =>
  rpc<string>("grant_history_share", { p_global: globalId, p_org: orgId, p_purpose: purpose, p_days: days });
export const stopHistoryShare = (globalId: string, orgId: string) => rpc<number>("stop_history_share", { p_global: globalId, p_org: orgId });
export const myConsents = () => cached("owner.consents", () => rpc<MyConsent[]>("my_consents"));
export const withdrawConsent = (c: MyConsent) =>
  c.kind === "reminders" ? rpc<string>("withdraw_reminder_consent", { p_id: c.id }) : rpc<string>("withdraw_consent", { p_id: c.id });

// ---------------------------------------------------------------- garage side
/** Until when the owner shares this vehicle's history with my garage (not logged; null = not shared). */
export const historyAccess = (orgId: string, assetId: string) => rpc<string | null>("history_access", { p_org: orgId, p_asset: assetId });
/** The shared history itself. Every call is logged and the owner can see it, so only on request. */
export const vehicleHistory = (orgId: string, assetId: string) => rpc<SharedJob[]>("vehicle_history", { p_org: orgId, p_asset: assetId });
