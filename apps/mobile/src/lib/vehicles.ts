import type { AddVehicleInput, VehicleAttributes } from "@garage/core";
import { supabase } from "./supabase";
import { cacheGet, cacheSetIfMissing, cacheValuesWithPrefix } from "./cache";
import { cached, isOffline, markOffline } from "./net";
import { filterVehicles, isNetworkError } from "./offline-core";

/** Data access for Step 2. The database enforces every rule (RLS, triggers); this file only calls it. */

export const PAGE_SIZE = 20;

export type VehicleRow = {
  asset_id: string;
  identifier_raw: string;
  identifier_key: string;
  attributes: Partial<VehicleAttributes>;
  customer_id: string;
  customer_name: string;
  customer_phone: string;
};

async function searchVehiclesLive(orgId: string, q: string, offset: number): Promise<VehicleRow[]> {
  const { data, error } = await supabase.rpc("search_assets", { p_org: orgId, p_q: q, p_limit: PAGE_SIZE, p_offset: offset });
  if (error) throw error;
  return (data ?? []) as VehicleRow[];
}

export async function addVehicle(orgId: string, input: AddVehicleInput): Promise<{ assetId: string; existed: boolean }> {
  const { data, error } = await supabase.rpc("add_vehicle", {
    p_org: orgId,
    p_plate: input.plate.raw,
    p_attributes: input.vehicle,
    p_phone: input.customer.phone,
    p_name: input.customer.name,
    p_reminder_consent: input.reminderConsent,
  });
  if (error) throw error;
  const row = (data as Array<{ asset_id: string; existed: boolean }> | null)?.[0];
  if (!row) throw new Error("no_result");
  return { assetId: row.asset_id, existed: row.existed };
}

/** Existing customer of this garage with this phone, if any (to fill the name). */
export async function findCustomerByPhone(orgId: string, e164: string): Promise<{ id: string; name: string } | null> {
  const { data, error } = await supabase
    .from("customers")
    .select("id, name")
    .eq("org_id", orgId)
    .eq("phone", e164)
    .is("archived_at", null)
    .maybeSingle();
  if (error) throw error;
  return data;
}

export type Vehicle = {
  id: string;
  identifier_raw: string;
  identifier_key: string;
  attributes: Partial<VehicleAttributes>;
  notes: string | null;
  customer: { id: string; name: string; phone: string } | null;
};

async function getVehicleLive(id: string): Promise<Vehicle | null> {
  const { data, error } = await supabase
    .from("assets")
    .select("id, identifier_raw, identifier_key, attributes, notes, customer:customers(id, name, phone)")
    .eq("id", id)
    .is("archived_at", null)
    .maybeSingle();
  if (error) throw error;
  return data as Vehicle | null;
}

export async function updateVehicle(id: string, patch: { identifier_raw: string; attributes: VehicleAttributes; notes: string | null }) {
  const { error } = await supabase.from("assets").update(patch).eq("id", id);
  if (error) throw error;
}

export async function archiveVehicle(id: string) {
  const { error } = await supabase.from("assets").update({ archived_at: new Date().toISOString() }).eq("id", id);
  if (error) throw error;
}

export async function changeOwner(assetId: string, phone: string, name: string) {
  const { error } = await supabase.rpc("change_vehicle_owner", { p_asset: assetId, p_phone: phone, p_name: name });
  if (error) throw error;
}

export type Customer = {
  id: string;
  name: string;
  phone: string;
  notes: string | null;
  vehicles: Array<{ id: string; identifier_key: string; attributes: Partial<VehicleAttributes>; archived_at: string | null }>;
  consents: Array<{ scope: string; revoked_at: string | null }>;
};

async function getCustomerLive(id: string): Promise<Customer | null> {
  const { data, error } = await supabase
    .from("customers")
    .select("id, name, phone, notes, vehicles:assets(id, identifier_key, attributes, archived_at), consents(scope, revoked_at)")
    .eq("id", id)
    .is("archived_at", null)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const c = data as Customer;
  return { ...c, vehicles: c.vehicles.filter((v) => !v.archived_at) };
}

export function hasReminderConsent(c: Customer): boolean {
  return c.consents.some((x) => x.scope === "reminders" && !x.revoked_at);
}

export async function updateCustomer(id: string, patch: { name: string; phone: string; notes: string | null }) {
  const { error } = await supabase.from("customers").update(patch).eq("id", id);
  if (error) throw error;
}

export async function archiveCustomer(id: string) {
  const { error } = await supabase.from("customers").update({ archived_at: new Date().toISOString() }).eq("id", id);
  if (error) throw error;
}

export async function setReminderConsent(customerId: string, granted: boolean) {
  const { error } = await supabase.rpc("set_reminder_consent", { p_customer: customerId, p_granted: granted });
  if (error) throw error;
}

// Read through the phone's saved copy (offline: last saved answer).
export const getCustomer = (id: string): Promise<Customer | null> => cached(`customer:${id}`, () => getCustomerLive(id));

/** A search row is enough to open the vehicle page offline (until the full page is saved). */
const rowToVehicle = (r: VehicleRow): Vehicle => ({
  id: r.asset_id,
  identifier_raw: r.identifier_raw,
  identifier_key: r.identifier_key,
  attributes: r.attributes,
  notes: null,
  customer: { id: r.customer_id, name: r.customer_name, phone: r.customer_phone },
});

function seedVehicles(rows: VehicleRow[]): VehicleRow[] {
  for (const r of rows) void cacheSetIfMissing(`vehicle:${r.asset_id}`, rowToVehicle(r));
  return rows;
}

/** Offline: find the vehicle in the vehicle lists saved on the phone. */
async function vehicleFromSavedLists(id: string): Promise<Vehicle | null> {
  for (const rows of await cacheValuesWithPrefix<VehicleRow[]>("vehicles.recent:")) {
    const r = rows.find((x) => x.asset_id === id);
    if (r) return rowToVehicle(r);
  }
  return null;
}

/** The vehicle page: saved page, else (offline) the row from a saved vehicle list. */
export async function getVehicle(id: string): Promise<Vehicle | null> {
  const key = `vehicle:${id}`;
  if (isOffline() && !(await cacheGet(key))) {
    const saved = await vehicleFromSavedLists(id);
    if (saved) return saved;
  }
  try {
    return await cached(key, () => getVehicleLive(id));
  } catch (e) {
    if (!isNetworkError(e)) throw e;
    const saved = await vehicleFromSavedLists(id);
    if (saved) return saved;
    throw e;
  }
}

/** Recent vehicles are saved on the phone; offline, a search looks through those. */
export async function searchVehicles(orgId: string, q: string, offset: number): Promise<VehicleRow[]> {
  const key = `vehicles.recent:${orgId}`;
  if (!q.trim() && offset === 0) return cached(key, () => searchVehiclesLive(orgId, q, offset).then(seedVehicles));
  const fromSaved = async (e: unknown) => {
    const hit = await cacheGet<VehicleRow[]>(key);
    markOffline(hit?.savedAt ?? null);
    if (!hit) throw e;
    return filterVehicles(hit.value, q);
  };
  if (isOffline() && offset === 0) return fromSaved(new Error("offline"));
  try {
    return seedVehicles(await searchVehiclesLive(orgId, q, offset));
  } catch (e) {
    if (!isNetworkError(e) || offset > 0) throw e;
    return fromSaved(e);
  }
}
