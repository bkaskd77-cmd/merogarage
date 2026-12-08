import { nepalToday, type PartQuality, type PartRequestInput, type PartSellerInput, type PartStatus } from "@garage/core";
import { cached } from "./net";
import { supabase } from "./supabase";

/**
 * Parts desk, Part A: the parts a job still needs. Sellers stay off the platform: the garage asks from its own
 * phone and records here whom it asked. Needs internet to change (like payments and photos); reading works offline.
 */

export type JobPart = {
  id: string;
  /** The work line this part is for (null for parts added before lines carried them, or whose line was deleted). */
  line_id: string | null;
  name: string;
  qty: number;
  part_number: string | null;
  note: string | null;
  status: PartStatus;
  seller_id: string | null;
  expected_on: string | null;
  quality: PartQuality | null;
  asked_at: string | null;
  ordered_at: string | null;
  arrived_at: string | null;
  created_by: string | null;
  created_at: string;
  asks: { seller_id: string; asked_at: string }[];
};
const COLS =
  "id, line_id, name, qty, part_number, note, status, seller_id, expected_on, quality, asked_at, ordered_at, arrived_at, created_by, created_at, asks:part_asks(seller_id, asked_at)";

async function listJobPartsLive(jobId: string): Promise<JobPart[]> {
  const { data, error } = await supabase.from("part_requests").select(COLS).eq("job_id", jobId).order("created_at").range(0, 29);
  if (error) throw error;
  return (data ?? []).map((p) => ({ ...p, qty: Number(p.qty) })) as JobPart[];
}
export const listJobParts = (jobId: string): Promise<JobPart[]> => cached(`job.parts:${jobId}`, () => listJobPartsLive(jobId));

/** "Need to get" on a part line: the part starts as "to get", linked to that line. */
export async function addPart(orgId: string, jobId: string, lineId: string, p: PartRequestInput) {
  const { error } = await supabase
    .from("part_requests")
    .insert({ org_id: orgId, job_id: jobId, line_id: lineId, name: p.name, qty: p.qty, part_number: p.partNumber ?? null, note: p.note ?? null });
  if (error) throw error;
}

/** line_id: only to put a part without a line on the bill (set once; the database refuses moving it). */
export type PartPatch = Partial<{ status: PartStatus; expected_on: string | null; seller_id: string | null; quality: PartQuality | null; line_id: string }>;
export async function updatePart(id: string, patch: PartPatch) {
  const { error } = await supabase.from("part_requests").update(patch).eq("id", id);
  if (error) throw error;
}

// ---------------------------------------------------------------- the garage's seller book
export type PartSeller = { id: string; name: string; phone: string | null };

async function listSellersLive(orgId: string): Promise<PartSeller[]> {
  const { data, error } = await supabase.from("part_sellers").select("id, name, phone").eq("org_id", orgId).order("name").range(0, 199);
  if (error) throw error;
  return (data ?? []) as PartSeller[];
}
export const listSellers = (orgId: string): Promise<PartSeller[]> => cached(`sellers:${orgId}`, () => listSellersLive(orgId));

/** Adds the seller, or returns the one with the same name. */
export async function saveSeller(orgId: string, s: PartSellerInput): Promise<string> {
  const { data, error } = await supabase.rpc("save_part_seller", { p_org: orgId, p_name: s.name, p_phone: s.phone ?? null });
  if (error) throw error;
  return data as string;
}

/** After the garage shared an ask from its phone: whom it asked about which parts. */
export async function recordAsks(partIds: string[], sellerId: string) {
  const { error } = await supabase.rpc("record_part_asks", { p_parts: partIds, p_seller: sellerId });
  if (error) throw error;
}

/** The garage's own phone number, for the end of the ask message. */
async function garagePhoneLive(orgId: string): Promise<string | null> {
  const { data, error } = await supabase.from("organizations").select("phone").eq("id", orgId).maybeSingle();
  if (error) throw error;
  return (data?.phone as string | undefined) ?? null;
}
export const garagePhone = (orgId: string): Promise<string | null> => cached(`garage.phone:${orgId}`, () => garagePhoneLive(orgId));

// ---------------------------------------------------------------- all open parts of the garage
export type OpenPart = {
  id: string;
  job_id: string;
  job_number: number;
  plate: string;
  name: string;
  qty: number;
  part_number: string | null;
  status: PartStatus;
  expected_on: string | null;
  seller_name: string | null;
  created_at: string;
  late: boolean;
};
export const OPEN_PARTS_PAGE = 30;

async function listOpenPartsLive(orgId: string, offset: number): Promise<OpenPart[]> {
  const { data, error } = await supabase.rpc("list_open_parts", { p_org: orgId, p_offset: offset });
  if (error) throw error;
  return ((data ?? []) as OpenPart[]).map((p) => ({ ...p, qty: Number(p.qty) }));
}
export const listOpenParts = (orgId: string, offset = 0): Promise<OpenPart[]> =>
  cached(`parts.open:${orgId}:${offset}`, () => listOpenPartsLive(orgId, offset));

/** For Today: how many parts are open, and how many of them are late. */
async function partsSummaryLive(orgId: string): Promise<{ open: number; late: number }> {
  const [open, late] = await Promise.all([
    supabase.from("part_requests").select("id", { count: "exact", head: true }).eq("org_id", orgId).in("status", ["to_get", "asked", "ordered"]),
    supabase.from("part_requests").select("id", { count: "exact", head: true }).eq("org_id", orgId).eq("status", "ordered").lt("expected_on", nepalToday()),
  ]);
  if (open.error) throw open.error;
  if (late.error) throw late.error;
  return { open: open.count ?? 0, late: late.count ?? 0 };
}
export const partsSummary = (orgId: string) => cached(`parts.sum:${orgId}`, () => partsSummaryLive(orgId));
