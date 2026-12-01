import { errorKey } from "./errors";
import { isOffline, markOffline, markOnline, onOnline } from "./net";
import { isNetworkError } from "./offline-core";
import { ensureQueue, mapped, markFailed, queueItems, removeItems, setIdMap } from "./queue";
import { supabase } from "./supabase";
import { dependentSeqs, type JobCreatePayload, type JobStatusPayload, type LineAddPayload, type QueueItem } from "./sync-core";

/**
 * Sends the waiting changes in order (Step 6C). One run at a time. A lost connection stops the run (it
 * continues when the internet is back); a server refusal marks that change, and what depends on it, as
 * "couldn't send" with the reason — nothing is dropped silently.
 */

let running: Promise<void> | null = null;

export function syncNow(): Promise<void> {
  running ??= run().finally(() => {
    running = null;
  });
  return running;
}

onOnline(() => void syncNow());

async function run() {
  await ensureQueue();
  for (;;) {
    if (isOffline()) return;
    const item = queueItems().find((i) => i.status === "pending");
    if (!item) return;
    try {
      await send(item);
      markOnline();
      await removeItems([item.seq]);
    } catch (e) {
      if (isNetworkError(e)) {
        markOffline(null);
        return;
      }
      await markFailed(item.seq, errorKey(e));
      for (const s of dependentSeqs(queueItems(), item)) await markFailed(s, "errors.sync_depends");
    }
  }
}

async function send(item: QueueItem) {
  switch (item.kind) {
    case "vehicle.add": {
      const p = item.payload;
      const { data, error } = await supabase.rpc("add_vehicle", {
        p_org: p.orgId,
        p_plate: p.plate,
        p_attributes: p.attributes,
        p_phone: p.phone,
        p_name: p.name,
        p_reminder_consent: p.consent,
      });
      if (error) throw error;
      const assetId = (data as Array<{ asset_id: string }> | null)?.[0]?.asset_id;
      if (!assetId) throw new Error("not_found");
      const { data: a, error: e2 } = await supabase.from("assets").select("customer_id").eq("id", assetId).single();
      if (e2) throw e2;
      await setIdMap(p.localAssetId, assetId);
      await setIdMap(p.localCustomerId, a.customer_id as string);
      return;
    }
    case "job.create":
      return sendJobCreate(item.payload);
    case "line.add":
      return sendLineAdd(item.payload);
    case "job.status":
      return sendJobStatus(item.payload);
  }
}

/** The same calls are used when online (sent at once) and from the queue: the server ignores repeats. */
export async function sendJobCreate(p: JobCreatePayload) {
  const { error } = await supabase.rpc("sync_create_job", {
    p_id: p.id,
    p_org: p.orgId,
    p_asset: mapped(p.assetId),
    p_complaint: p.complaint,
    p_odometer_km: p.odometerKm,
    p_promised_at: p.promisedAt,
    p_assigned_to: p.assignedTo,
    p_notes: p.notes,
    // Only when written, so the call stays the same as before otherwise.
    ...(p.battery ? { p_battery_soh: p.battery.sohPct, p_battery_method: p.battery.method } : {}),
  });
  if (error) throw error;
}

export async function sendLineAdd(p: LineAddPayload) {
  const { error } = await supabase.rpc("sync_add_line", {
    p_id: p.id,
    p_job: p.jobId,
    p_kind: p.kind,
    p_description: p.description,
    p_qty: p.qty,
    p_unit_price_paisa: p.unitPricePaisa,
    p_position: p.position,
    // Part details only when there are some, so the call stays the same as before otherwise.
    ...(p.partSource ? { p_part_source: p.partSource } : {}),
    ...(p.sellerName ? { p_seller_name: p.sellerName } : {}),
    ...(p.partBrand ? { p_part_brand: p.partBrand } : {}),
    ...(p.partNumber ? { p_part_number: p.partNumber } : {}),
  });
  if (error) throw error;
}

export async function sendJobStatus(p: JobStatusPayload) {
  const { error } = await supabase.rpc("sync_set_status", { p_job: p.jobId, p_from: p.from, p_to: p.to });
  if (error) throw error;
}
