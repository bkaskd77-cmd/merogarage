import { cancelReasonSchema, docNumberLabel, formatNpr, isOpenStatus, type JobStatus } from "@garage/core";
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Alert } from "react-native";
import type { PdfLabels } from "../lib/doc-html";
import { cancelDocument, issueEstimate, listJobDocs, shareDocPdf, type Doc } from "../lib/documents";
import { errorKey } from "../lib/errors";
import { bsDate, uiLang } from "../lib/format";
import { Button, Card, CardHeader, Field, LineRow, Note } from "../ui/kit";

/**
 * Locked estimates and receipts of a job (Foundations Part 3): PDF with QR check to share or print, the list of
 * numbers issued, and (owner/manager) cancelling a wrong estimate with a reason. Receipts follow the job.
 */
export function JobDocuments({
  job,
  hasLines,
  canCancel,
  refreshKey,
}: {
  job: { id: string; status: JobStatus; estimate_version: number };
  hasLines: boolean;
  canCancel: boolean;
  refreshKey: number;
}) {
  const { t, i18n } = useTranslation();
  const lang = uiLang(i18n.language);
  const [docs, setDocs] = useState<Doc[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState<Doc | null>(null);
  const [reason, setReason] = useState("");

  const reload = useCallback(async () => {
    try {
      setDocs(await listJobDocs(job.id));
    } catch {
      setDocs([]); // the job still works without this list (e.g. offline before it was ever loaded)
    }
  }, [job.id]);
  useEffect(() => {
    void reload();
  }, [reload, job.status, job.estimate_version, refreshKey]);

  const labels: PdfLabels = {
    title: { estimate: t("docs.kinds.estimate"), receipt: t("docs.kinds.receipt") },
    number: t("pdf.number"),
    date: t("pdf.date"),
    customer: t("pdf.customer"),
    vehicle: t("pdf.vehicle"),
    job: t("pdf.job"),
    item: t("pdf.item"),
    qty: t("pdf.qty"),
    rate: t("pdf.rate"),
    amount: t("pdf.amount"),
    subtotal: t("pdf.subtotal"),
    discount: t("pdf.discount"),
    total: t("pdf.total"),
    pan: t("pdf.pan"),
    scan: t("pdf.scan"),
    cancelled: t("pdf.cancelled"),
    footer: t("pdf.footer"),
  };

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(t(errorKey(e)));
    } finally {
      setBusy(false);
    }
  };
  const share = (d: Doc) => run(() => shareDocPdf(d, lang, labels));
  const estimatePdf = () =>
    run(async () => {
      const d = await issueEstimate(job.id);
      await reload();
      await shareDocPdf(d, lang, labels);
    });
  const saveCancel = () => {
    const parsed = cancelReasonSchema.safeParse(reason);
    if (!parsed.success || !cancelling) return setError(t("errors.doc.reason"));
    const d = cancelling;
    void run(async () => {
      await cancelDocument(d.id, parsed.data);
      setCancelling(null);
      setReason("");
      await reload();
    });
  };
  const open = (d: Doc) =>
    Alert.alert(`${t(`docs.kinds.${d.kind}`)} ${docNumberLabel(d.kind, d.fiscal_year, d.number, lang)}`, undefined, [
      { text: t("docs.pdf"), onPress: () => void share(d) },
      ...(canCancel && d.kind === "estimate" && d.status === "issued"
        ? [{ text: t("docs.cancel"), style: "destructive" as const, onPress: () => setCancelling(d) }]
        : []),
      { text: t("common.close"), style: "cancel" as const },
    ]);

  const receipt = docs.find((d) => d.kind === "receipt" && d.status === "issued");
  const canEstimate = isOpenStatus(job.status) && hasLines;
  const note = (d: Doc) =>
    d.status === "cancelled"
      ? t("docs.cancelledBecause", { reason: d.cancel_reason === "replaced" ? t("docs.replacedReason") : d.cancel_reason === "job cancelled" ? t("docs.jobCancelledReason") : d.cancel_reason })
      : d.replaced_by
        ? t("docs.newer")
        : "";

  return (
    <Card>
      <CardHeader title={t("docs.title")} />
      {canEstimate ? <Button variant="outline" title={t("docs.estimatePdf")} onPress={() => void estimatePdf()} busy={busy} /> : null}
      {job.status === "delivered" && receipt ? <Button variant="outline" title={t("docs.receiptPdf")} onPress={() => void share(receipt)} busy={busy} /> : null}
      {docs.length === 0 ? <Note>{t("docs.none")}</Note> : null}
      {docs.map((d) => (
        <LineRow
          key={d.id}
          title={`${t(`docs.kinds.${d.kind}`)} ${docNumberLabel(d.kind, d.fiscal_year, d.number, lang)}`}
          subtitle={[bsDate(d.issued_at, lang), formatNpr(d.total_paisa, lang), note(d)].filter(Boolean).join(" · ")}
          amount={d.status === "cancelled" ? t("docs.cancelledShort") : "PDF"}
          onPress={() => open(d)}
        />
      ))}
      {cancelling ? (
        <>
          <Field label={t("docs.reason")} value={reason} onChangeText={setReason} maxLength={200} autoFocus />
          <Button title={t("docs.cancel")} onPress={saveCancel} busy={busy} />
          <Button variant="link" title={t("common.close")} onPress={() => setCancelling(null)} />
        </>
      ) : null}
      {error ? <Note tone="danger">{error}</Note> : null}
    </Card>
  );
}
