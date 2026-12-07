import type { DateRange } from "@garage/core";
import { cached } from "./net";
import { sharePdf } from "./pdf-share";
import { reportHtml, type GarageReport, type ReportLabels, type ReportMeta } from "./report-html";
import { supabase } from "./supabase";

/** Garage reports (Garage depth, Part C). One server call per period; the database checks the role. */

async function getGarageReportLive(orgId: string, range: DateRange): Promise<GarageReport> {
  const { data, error } = await supabase.rpc("garage_report", { p_org: orgId, p_from: range.from, p_to: range.to });
  if (error) throw error;
  return data as GarageReport;
}

/** Read through the phone's saved copy (offline: the last answer for this period). */
export const getGarageReport = (orgId: string, range: DateRange): Promise<GarageReport> =>
  cached(`report:${orgId}:${range.from}:${range.to}`, () => getGarageReportLive(orgId, range));

/** Makes the one-page PDF on the phone and opens the share sheet. */
export async function shareReportPdf(report: GarageReport, meta: ReportMeta, lang: "ne" | "en", labels: ReportLabels, fileName: string) {
  await sharePdf(reportHtml(report, meta, lang, labels), fileName, `${labels.title} · ${meta.period}`);
}
