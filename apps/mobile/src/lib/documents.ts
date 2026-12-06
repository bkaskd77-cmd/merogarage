import type { DocKind, DocSnapshot, DocStatus } from "@garage/core";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import { docCheckLink, linkPageReady } from "./config";
import { docHtml, type PdfLabels } from "./doc-html";
import { cached } from "./net";
import { supabase } from "./supabase";

/** Locked estimates and receipts (Foundations Part 3). The database numbers, freezes and checks them. */

export type Doc = {
  id: string;
  kind: DocKind;
  fiscal_year: number;
  number: number;
  status: DocStatus;
  cancel_reason: string | null;
  replaced_by: string | null;
  issued_at: string;
  total_paisa: number;
  check_token: string;
  snapshot: DocSnapshot;
};
const COLS = "id, kind, fiscal_year, number, status, cancel_reason, replaced_by, issued_at, total_paisa, check_token, snapshot";

async function listJobDocsLive(jobId: string): Promise<Doc[]> {
  const { data, error } = await supabase.from("documents").select(COLS).eq("job_id", jobId).order("issued_at", { ascending: false }).range(0, 19);
  if (error) throw error;
  return (data ?? []) as Doc[];
}
export const listJobDocs = (jobId: string): Promise<Doc[]> => cached(`job.docs:${jobId}`, () => listJobDocsLive(jobId));

/** The estimate as it is now: the same one if nothing changed since it was last shared or printed, else the next number. */
export async function issueEstimate(jobId: string): Promise<Doc> {
  const { data, error } = await supabase.rpc("issue_estimate", { p_job: jobId });
  if (error) throw error;
  return data as Doc;
}

/** Owner/manager, estimates only, with a reason (the database refuses everything else). */
export async function cancelDocument(id: string, reason: string) {
  const { error } = await supabase.rpc("cancel_document", { p_doc: id, p_reason: reason });
  if (error) throw error;
}

/** Makes the PDF on the phone (works offline once the document is saved) and opens the share sheet. */
export async function shareDocPdf(doc: Doc, lang: "ne" | "en", labels: PdfLabels) {
  const html = docHtml(doc, lang, labels, linkPageReady ? docCheckLink(doc.check_token) : null);
  const { uri } = await Print.printToFileAsync({ html, width: 595, height: 842 }); // A4 at 72 PPI
  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(uri, { mimeType: "application/pdf", UTI: "com.adobe.pdf", dialogTitle: labels.title[doc.kind] });
  } else {
    await Print.printAsync({ uri });
  }
}
