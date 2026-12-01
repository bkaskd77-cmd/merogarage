import { isOpenStatus, lineTotalPaisa, type BatteryMethod, type JobStatus, type LineKind, type PartSource, type VehicleAttributes } from "@garage/core";
import type { Job, JobLine, JobListRow } from "./jobs";
import type { Vehicle, VehicleRow } from "./vehicles";

/**
 * Offline changes (Step 6C), pure part: what a waiting change looks like, how waiting changes show on top
 * of server data, and which changes fail together. No React Native here, so it is unit tested.
 */

export type VehicleAddPayload = {
  localAssetId: string;
  localCustomerId: string;
  orgId: string;
  plate: string;
  plateKey: string;
  attributes: Partial<VehicleAttributes>;
  phone: string;
  name: string;
  consent: boolean;
};
export type JobCreatePayload = {
  id: string;
  orgId: string;
  assetId: string;
  complaint: string;
  odometerKm: number | null;
  promisedAt: string | null;
  assignedTo: string | null;
  notes: string | null;
  /** Battery health written on the New job form (EVs/hybrids). Sent with the job. Missing on older saved changes. */
  battery?: { sohPct: number; method: BatteryMethod };
  // only for showing the job before it is sent
  plateKey: string;
  attributes: Partial<VehicleAttributes>;
  customerId: string;
  customerName: string;
  customerPhone: string;
};
/** Part details (Foundations F6) are optional: changes saved by older app versions have none. */
export type LinePartDetails = { partSource?: PartSource; sellerName?: string; partBrand?: string; partNumber?: string };
export type LineAddPayload = { id: string; jobId: string; kind: LineKind; description: string; qty: number; unitPricePaisa: number; position: number } & LinePartDetails;
export type JobStatusPayload = { jobId: string; from: JobStatus; to: JobStatus };

type Base = { seq: number; status: "pending" | "failed"; error: string | null; createdAt: number };
export type QueueItem =
  | (Base & { kind: "vehicle.add"; payload: VehicleAddPayload })
  | (Base & { kind: "job.create"; payload: JobCreatePayload })
  | (Base & { kind: "line.add"; payload: LineAddPayload })
  | (Base & { kind: "job.status"; payload: JobStatusPayload });
export type QueueKind = QueueItem["kind"];
export type PayloadOf<K extends QueueKind> = Extract<QueueItem, { kind: K }>["payload"];

/** Random UUID v4 from 16 random bytes. */
export function uuidV4(bytes: Uint8Array): string {
  const b = Array.from(bytes.slice(0, 16));
  b[6] = (b[6]! & 0x0f) | 0x40;
  b[8] = (b[8]! & 0x3f) | 0x80;
  const h = b.map((x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

const pending = (items: readonly QueueItem[]) => items.filter((i) => i.status === "pending");

/** The job id a change belongs to (if any). */
function jobIdOf(i: QueueItem): string | null {
  if (i.kind === "job.create") return i.payload.id;
  if (i.kind === "line.add" || i.kind === "job.status") return i.payload.jobId;
  return null;
}

export function hasPendingCreate(items: readonly QueueItem[], jobId: string): boolean {
  return pending(items).some((i) => i.kind === "job.create" && i.payload.id === jobId);
}
/** Any waiting change for this job (new changes must wait behind them, in order). */
export function hasPendingForJob(items: readonly QueueItem[], jobId: string): boolean {
  return pending(items).some((i) => jobIdOf(i) === jobId);
}
export function pendingVehicle(items: readonly QueueItem[], assetId: string): VehicleAddPayload | null {
  const i = pending(items).find((x) => x.kind === "vehicle.add" && x.payload.localAssetId === assetId);
  return i && i.kind === "vehicle.add" ? i.payload : null;
}

export function localVehicle(p: VehicleAddPayload): Vehicle & { pending: true } {
  return {
    id: p.localAssetId,
    identifier_raw: p.plate,
    identifier_key: p.plateKey,
    attributes: p.attributes,
    notes: null,
    customer: { id: p.localCustomerId, name: p.name, phone: p.phone },
    pending: true,
  };
}

/** Vehicles added offline, as search rows (newest first). */
export function pendingVehicleRows(items: readonly QueueItem[], orgId: string): Array<VehicleRow & { pending: true }> {
  return pending(items)
    .filter((i): i is Extract<QueueItem, { kind: "vehicle.add" }> => i.kind === "vehicle.add" && i.payload.orgId === orgId)
    .reverse()
    .map((i) => ({
      asset_id: i.payload.localAssetId,
      identifier_raw: i.payload.plate,
      identifier_key: i.payload.plateKey,
      attributes: i.payload.attributes,
      customer_id: i.payload.localCustomerId,
      customer_name: i.payload.name,
      customer_phone: i.payload.phone,
      pending: true,
    }));
}

export type WithPending<T> = T & { pending?: boolean };

export function localJob(p: JobCreatePayload): WithPending<Job> {
  return {
    id: p.id,
    org_id: p.orgId,
    number: 0,
    status: "received",
    complaint: p.complaint,
    notes: p.notes,
    odometer_km: p.odometerKm,
    promised_at: p.promisedAt,
    assigned_to: p.assignedTo,
    subtotal_paisa: 0,
    discount_paisa: 0,
    total_paisa: 0,
    paid_paisa: 0,
    balance_paisa: 0,
    delivered_at: null,
    receipt_no: null,
    estimate_version: 1,
    approved_version: null,
    approved_at: null,
    approval_method: null,
    call_requested_at: null,
    asset: { id: p.assetId, identifier_key: p.plateKey, attributes: p.attributes },
    customer: { id: p.customerId, name: p.customerName, phone: p.customerPhone },
    pending: true,
  };
}

/** Waiting lines and status for one job: extra total and the latest status (if changed). */
function jobChanges(items: readonly QueueItem[], jobId: string) {
  let extra = 0;
  let status: JobStatus | null = null;
  let statusAt: number | null = null;
  let any = false;
  for (const i of pending(items)) {
    if (jobIdOf(i) !== jobId) continue;
    any = true;
    if (i.kind === "line.add") extra += lineTotalPaisa(i.payload.qty, i.payload.unitPricePaisa);
    if (i.kind === "job.status") {
      status = i.payload.to;
      statusAt = i.createdAt;
    }
  }
  return { extra, status, statusAt, any };
}

/** A job as the phone should show it: the server's (or the offline-made) job plus waiting changes. */
export function overlayJob(job: Job | null, jobId: string, items: readonly QueueItem[]): WithPending<Job> | null {
  const create = pending(items).find((i) => i.kind === "job.create" && i.payload.id === jobId);
  const base: WithPending<Job> | null = job ?? (create && create.kind === "job.create" ? localJob(create.payload) : null);
  if (!base) return null;
  const c = jobChanges(items, jobId);
  if (!c.any) return base;
  const subtotal = base.subtotal_paisa + c.extra;
  const total = Math.max(subtotal - base.discount_paisa, 0);
  return {
    ...base,
    subtotal_paisa: subtotal,
    total_paisa: total,
    balance_paisa: total - base.paid_paisa,
    status: c.status ?? base.status,
    delivered_at: c.status === "delivered" && c.statusAt ? new Date(c.statusAt).toISOString() : c.status ? null : base.delivered_at,
    pending: true,
  };
}

/** Lines plus the ones added offline and not sent yet. */
export function overlayLines(lines: readonly JobLine[], jobId: string, items: readonly QueueItem[]): Array<WithPending<JobLine>> {
  const have = new Set(lines.map((l) => l.id));
  const extra = pending(items)
    .filter((i): i is Extract<QueueItem, { kind: "line.add" }> => i.kind === "line.add" && i.payload.jobId === jobId && !have.has(i.payload.id))
    .map((i) => ({
      id: i.payload.id,
      kind: i.payload.kind,
      description: i.payload.description,
      qty: i.payload.qty,
      unit_price_paisa: i.payload.unitPricePaisa,
      line_total_paisa: lineTotalPaisa(i.payload.qty, i.payload.unitPricePaisa),
      part_source: i.payload.partSource ?? null,
      seller_name: i.payload.sellerName ?? null,
      part_brand: i.payload.partBrand ?? null,
      part_number: i.payload.partNumber ?? null,
      pending: true,
    }));
  return [...lines, ...extra];
}

/** Open jobs list: offline-made jobs on top, waiting changes applied, closed ones dropped. */
export function overlayOpenJobs(rows: readonly JobListRow[], items: readonly QueueItem[], orgId: string): Array<WithPending<JobListRow>> {
  const have = new Set(rows.map((r) => r.id));
  const created = pending(items)
    .filter((i): i is Extract<QueueItem, { kind: "job.create" }> => i.kind === "job.create" && i.payload.orgId === orgId && !have.has(i.payload.id))
    .reverse()
    .map(
      (i): WithPending<JobListRow> => ({
        id: i.payload.id,
        number: 0,
        status: "received",
        complaint: i.payload.complaint,
        promised_at: i.payload.promisedAt,
        total_paisa: 0,
        estimate_version: 1,
        approved_version: null,
        approved_at: null,
        call_requested_at: null,
        asset: { identifier_key: i.payload.plateKey },
        customer: { name: i.payload.customerName },
        pending: true,
      }),
    );
  return [...created, ...rows]
    .map((r) => {
      const c = jobChanges(items, r.id);
      return c.any ? { ...r, status: c.status ?? r.status, total_paisa: r.total_paisa + c.extra, pending: true } : r;
    })
    .filter((r) => isOpenStatus(r.status));
}

/** Changes that cannot be sent once this one failed (a job whose vehicle failed, lines of a failed job). */
export function dependentSeqs(items: readonly QueueItem[], failed: QueueItem, opts: { anyStatus?: boolean } = {}): number[] {
  const out: number[] = [];
  const deadJobs = new Set<string>();
  const deadAssets = new Set<string>();
  if (failed.kind === "vehicle.add") deadAssets.add(failed.payload.localAssetId);
  if (failed.kind === "job.create") deadJobs.add(failed.payload.id);
  for (const i of items) {
    if (i.seq <= failed.seq || (!opts.anyStatus && i.status !== "pending")) continue;
    if (i.kind === "job.create" && deadAssets.has(i.payload.assetId)) {
      deadJobs.add(i.payload.id);
      out.push(i.seq);
    } else if ((i.kind === "line.add" || i.kind === "job.status") && deadJobs.has(i.payload.jobId)) {
      out.push(i.seq);
    }
  }
  return out;
}
