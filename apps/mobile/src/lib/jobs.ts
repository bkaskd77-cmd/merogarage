import { OPEN_STATUSES, type JobLineInput, type VehicleAttributes, type JobStatus, type LineKind, type NewJobInput, type Role } from "@garage/core";
import { supabase } from "./supabase";
import { cached } from "./net";

/** Data access for job cards. The database enforces every rule (RLS, triggers); this file only calls it. */

export type JobListRow = {
  id: string;
  number: number;
  status: JobStatus;
  complaint: string;
  promised_at: string | null;
  total_paisa: number;
  estimate_version: number;
  approved_version: number | null;
  approved_at: string | null;
  call_requested_at: string | null;
  asset: { identifier_key: string } | null;
  customer: { name: string } | null;
};

async function listOpenJobsLive(orgId: string): Promise<JobListRow[]> {
  const { data, error } = await supabase
    .from("jobs")
    .select("id, number, status, complaint, promised_at, total_paisa, estimate_version, approved_version, approved_at, call_requested_at, asset:assets(identifier_key), customer:customers(name)")
    .eq("org_id", orgId)
    .in("status", [...OPEN_STATUSES])
    .order("created_at", { ascending: false })
    .range(0, 99);
  if (error) throw error;
  return (data ?? []) as unknown as JobListRow[];
}

export type VehicleJobRow = { id: string; number: number; status: JobStatus; complaint: string; total_paisa: number; created_at: string };

async function listVehicleJobsLive(assetId: string): Promise<VehicleJobRow[]> {
  const { data, error } = await supabase
    .from("jobs")
    .select("id, number, status, complaint, total_paisa, created_at")
    .eq("asset_id", assetId)
    .order("created_at", { ascending: false })
    .range(0, 19);
  if (error) throw error;
  return (data ?? []) as VehicleJobRow[];
}

export type Job = {
  id: string;
  org_id: string;
  number: number;
  status: JobStatus;
  complaint: string;
  notes: string | null;
  odometer_km: number | null;
  promised_at: string | null;
  assigned_to: string | null;
  subtotal_paisa: number;
  discount_paisa: number;
  total_paisa: number;
  paid_paisa: number;
  balance_paisa: number;
  delivered_at: string | null;
  receipt_no: number | null;
  estimate_version: number;
  approved_version: number | null;
  approved_at: string | null;
  approval_method: "link" | "in_person" | null;
  call_requested_at: string | null;
  asset: { id: string; identifier_key: string; attributes: Partial<VehicleAttributes> } | null;
  customer: { id: string; name: string; phone: string } | null;
};

async function getJobLive(id: string): Promise<Job | null> {
  const { data, error } = await supabase
    .from("jobs")
    .select(
      "id, org_id, number, status, complaint, notes, odometer_km, promised_at, assigned_to, subtotal_paisa, discount_paisa, total_paisa, paid_paisa, balance_paisa, delivered_at, receipt_no, estimate_version, approved_version, approved_at, approval_method, call_requested_at, asset:assets(id, identifier_key, attributes), customer:customers(id, name, phone)",
    )
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  return data as unknown as Job | null;
}

export type ApprovalState = "none" | "approved" | "changed";
export function approvalState(j: Pick<Job, "approved_version" | "estimate_version">): ApprovalState {
  if (j.approved_version == null) return "none";
  return j.approved_version === j.estimate_version ? "approved" : "changed";
}

export type JobLine = {
  id: string;
  kind: LineKind;
  description: string;
  qty: number;
  unit_price_paisa: number;
  line_total_paisa: number;
};

async function getJobLinesLive(jobId: string): Promise<JobLine[]> {
  const { data, error } = await supabase
    .from("job_lines")
    .select("id, kind, description, qty, unit_price_paisa, line_total_paisa")
    .eq("job_id", jobId)
    .order("position")
    .order("created_at");
  if (error) throw error;
  return (data ?? []).map((l) => ({ ...l, qty: Number(l.qty) })) as JobLine[];
}

export type JobEvent = { id: number; kind: "status" | "approval" | "call_request"; status: JobStatus | null; detail: { method?: string } | null; at: string };

async function getJobEventsLive(jobId: string): Promise<JobEvent[]> {
  const { data, error } = await supabase
    .from("job_events")
    .select("id, kind, status, detail, at")
    .eq("job_id", jobId)
    .order("at", { ascending: false })
    .range(0, 49);
  if (error) throw error;
  return (data ?? []) as JobEvent[];
}

export async function createJob(orgId: string, input: NewJobInput): Promise<string> {
  const { data, error } = await supabase
    .from("jobs")
    .insert({
      org_id: orgId,
      asset_id: input.assetId,
      customer_id: input.customerId,
      complaint: input.complaint,
      odometer_km: input.odometerKm ?? null,
      promised_at: input.promisedAt ?? null,
      assigned_to: input.assignedTo ?? null,
      notes: input.notes || null,
    })
    .select("id")
    .single();
  if (error) throw error;
  return data.id as string;
}

export type JobPatch = Partial<{
  status: JobStatus;
  complaint: string;
  notes: string | null;
  odometer_km: number | null;
  promised_at: string | null;
  assigned_to: string | null;
  discount_paisa: number;
}>;

export async function updateJob(id: string, patch: JobPatch) {
  const { error } = await supabase.from("jobs").update(patch).eq("id", id);
  if (error) throw error;
}

/** Staff records that the customer approved this exact estimate version in person. */
export async function approveInPerson(id: string, version: number) {
  const { error } = await supabase.from("jobs").update({ approved_version: version }).eq("id", id);
  if (error) throw error;
}

export async function addLine(jobId: string, orgId: string, line: JobLineInput, position: number) {
  const { error } = await supabase.from("job_lines").insert({
    job_id: jobId,
    org_id: orgId,
    kind: line.kind,
    description: line.description,
    qty: line.qty,
    unit_price_paisa: line.unitPricePaisa,
    position,
  });
  if (error) throw error;
}

export async function updateLine(lineId: string, line: JobLineInput) {
  const { error } = await supabase
    .from("job_lines")
    .update({ kind: line.kind, description: line.description, qty: line.qty, unit_price_paisa: line.unitPricePaisa })
    .eq("id", lineId);
  if (error) throw error;
}

export async function deleteLine(lineId: string) {
  const { error } = await supabase.from("job_lines").delete().eq("id", lineId);
  if (error) throw error;
}

export type Suggestion = { description: string; kind: LineKind; unit_price_paisa: number };

export async function suggestLines(orgId: string, q: string): Promise<Suggestion[]> {
  const { data, error } = await supabase.rpc("suggest_job_lines", { p_org: orgId, p_q: q, p_limit: 6 });
  if (error) throw error;
  return (data ?? []) as Suggestion[];
}

export type Staff = { user_id: string; role: Role; display_name: string | null };

async function listStaffLive(orgId: string): Promise<Staff[]> {
  const { data, error } = await supabase
    .from("members")
    .select("user_id, role, display_name")
    .eq("org_id", orgId)
    .eq("active", true)
    .order("created_at");
  if (error) throw error;
  return (data ?? []) as Staff[];
}

/** The customer asked for a call after their last approval (shown as a red note). */
export function callPending(j: Pick<Job, "call_requested_at" | "approved_at" | "status">): boolean {
  if (!j.call_requested_at || !["received", "working", "waiting_parts", "ready"].includes(j.status)) return false;
  return !j.approved_at || j.call_requested_at > j.approved_at;
}

/** The job's private link token (created on first share). */
export async function shareJobLink(jobId: string): Promise<string> {
  const { data, error } = await supabase.rpc("share_job_link", { p_job: jobId });
  if (error) throw error;
  return data as string;
}

async function hasActiveLinkLive(jobId: string): Promise<boolean> {
  const { data, error } = await supabase.from("job_links").select("id").eq("job_id", jobId).is("revoked_at", null).limit(1);
  if (error) throw error;
  return (data ?? []).length > 0;
}

export async function stopSharing(jobId: string) {
  const { error } = await supabase.rpc("stop_sharing_job", { p_job: jobId });
  if (error) throw error;
}

// Read through the phone's saved copy (offline: last saved answer).
export const listOpenJobs = (orgId: string): Promise<JobListRow[]> => cached(`jobs.open:${orgId}`, () => listOpenJobsLive(orgId));
export const listVehicleJobs = (assetId: string): Promise<VehicleJobRow[]> => cached(`vehicle.jobs:${assetId}`, () => listVehicleJobsLive(assetId));
export const getJob = (id: string): Promise<Job | null> => cached(`job:${id}`, () => getJobLive(id));
export const getJobLines = (jobId: string): Promise<JobLine[]> => cached(`job.lines:${jobId}`, () => getJobLinesLive(jobId));
export const getJobEvents = (jobId: string): Promise<JobEvent[]> => cached(`job.events:${jobId}`, () => getJobEventsLive(jobId));
export const listStaff = (orgId: string): Promise<Staff[]> => cached(`staff:${orgId}`, () => listStaffLive(orgId));
export const hasActiveLink = (jobId: string): Promise<boolean> => cached(`job.link:${jobId}`, () => hasActiveLinkLive(jobId));

let lastPrefetch = 0;
/** Save the open jobs' details on the phone (at most every 15 minutes) so they open without internet. */
export async function prefetchJobs(rows: ReadonlyArray<{ id: string }>) {
  if (Date.now() - lastPrefetch < 15 * 60_000) return;
  lastPrefetch = Date.now();
  for (const r of rows.slice(0, 20)) {
    try {
      await Promise.all([getJob(r.id), getJobLines(r.id)]);
    } catch {
      return; // offline or a problem: try again next time
    }
  }
}
