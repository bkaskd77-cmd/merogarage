import type { BatteryMethod, BatteryReadingInput } from "@garage/core";
import { cached } from "./net";
import { mapped } from "./queue";
import { supabase } from "./supabase";

/** Battery health (SoH) readings on EV and hybrid jobs (Foundations F6). The database sets the vehicle, reader and time. */

export type BatteryReading = { id: string; job_id: string; soh_pct: number; method: BatteryMethod; device: string | null; read_at: string };
const COLS = "id, job_id, soh_pct, method, device, read_at";

async function listJobBatteryLive(jobId: string): Promise<BatteryReading[]> {
  const { data, error } = await supabase.from("battery_readings").select(COLS).eq("job_id", jobId).order("read_at").range(0, 9);
  if (error) throw error;
  return (data ?? []) as BatteryReading[];
}
export const listJobBattery = (jobId: string): Promise<BatteryReading[]> => cached(`job.battery:${jobId}`, () => listJobBatteryLive(jobId));

/** The vehicle's history, newest first (this business only). */
async function listVehicleBatteryLive(assetId: string): Promise<BatteryReading[]> {
  const { data, error } = await supabase
    .from("battery_readings")
    .select(COLS)
    .eq("asset_id", assetId)
    .order("read_at", { ascending: false })
    .range(0, 9);
  if (error) throw error;
  return (data ?? []) as BatteryReading[];
}
export const listVehicleBattery = (assetId: string): Promise<BatteryReading[]> =>
  cached(`vehicle.battery:${mapped(assetId)}`, () => listVehicleBatteryLive(mapped(assetId)));

export async function addBatteryReading(orgId: string, jobId: string, r: BatteryReadingInput) {
  const { error } = await supabase
    .from("battery_readings")
    .insert({ org_id: orgId, job_id: jobId, soh_pct: r.sohPct, method: r.method, device: r.device ?? null });
  if (error) throw error;
}

/** Owner/manager only (the database refuses others). A wrong reading is removed, never edited. */
export async function deleteBatteryReading(id: string) {
  const { error } = await supabase.from("battery_readings").delete().eq("id", id);
  if (error) throw error;
}
