import type { BusinessType, TypeStatus, VerificationStatus } from "@garage/core";
import { cached } from "./net";
import { supabase } from "./supabase";

/** Business types and verification (Foundations F1). The database decides; this only reads and asks. */

export type BusinessInfo = {
  types: Array<{ type: BusinessType; status: TypeStatus }>;
  verification: VerificationStatus;
};

async function getBusinessInfoLive(orgId: string): Promise<BusinessInfo> {
  const [types, org] = await Promise.all([
    supabase.from("business_types").select("type, status").eq("org_id", orgId),
    supabase.from("organizations").select("verification_status").eq("id", orgId).single(),
  ]);
  if (types.error) throw types.error;
  if (org.error) throw org.error;
  return { types: (types.data ?? []) as BusinessInfo["types"], verification: org.data.verification_status as VerificationStatus };
}
export const getBusinessInfo = (orgId: string): Promise<BusinessInfo> => cached(`business:${orgId}`, () => getBusinessInfoLive(orgId));

export type BusinessDetails = { pan: string | null; vat_registered: boolean };

/** Owner and manager only (others get nothing back). Never saved on the phone: the PAN can be personal. */
export async function getBusinessDetails(orgId: string): Promise<BusinessDetails | null> {
  const { data, error } = await supabase.from("business_details").select("pan, vat_registered").eq("org_id", orgId).maybeSingle();
  if (error) throw error;
  return (data as BusinessDetails | null) ?? null;
}

/** Owner only (the database refuses everyone else). */
export async function saveBusinessDetails(orgId: string, details: BusinessDetails) {
  const { error } = await supabase.from("business_details").upsert({ org_id: orgId, ...details }, { onConflict: "org_id" });
  if (error) throw error;
}

export async function requestVerification(orgId: string): Promise<VerificationStatus> {
  const { data, error } = await supabase.rpc("request_verification", { p_org: orgId });
  if (error) throw error;
  return data as VerificationStatus;
}
