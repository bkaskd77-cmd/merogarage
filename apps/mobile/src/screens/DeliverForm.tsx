import { canRecordPayment, formatNpr, PAYMENT_METHODS, paymentSchema, rupeesToPaisa, type PaymentMethod, type Role } from "@garage/core";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { errorKey } from "../lib/errors";
import { relTime, uiLang } from "../lib/format";
import { moveStatus } from "../lib/jobs";
import { getMechanicsTakePayments, listPaymentClaims, recordPayment, type PaymentClaim } from "../lib/payments";
import { Button, Card, Choices, Field, Note, Row, Screen } from "../ui/kit";

type DeliverJob = { id: string; org_id: string; status: Parameters<typeof moveStatus>[0]["status"]; total_paisa: number; paid_paisa: number; balance_paisa: number };

/**
 * Delivering with money still open (owner, 9 Dec 2026): say it out loud. "Pay now" records the payment (cash, QR or
 * bank; part is fine, the rest stays as udharo) and delivers. "Deliver on udharo" delivers; the balance goes to Udharo.
 * Nothing is udharo by accident, and nothing is delivered as paid when it is not. We only record; no money moves.
 */
export function DeliverForm({
  job,
  role,
  title,
  onCancel,
  onDelivered,
}: {
  job: DeliverJob;
  role: Role;
  title: string;
  onCancel: () => void;
  /** onUdharo: delivered with a balance left. */
  onDelivered: (onUdharo: boolean) => void;
}) {
  const { t, i18n } = useTranslation();
  const lang = uiLang(i18n.language);
  const [mechanicsAllowed, setMechanicsAllowed] = useState(false);
  const [paying, setPaying] = useState(false);
  const [amount, setAmount] = useState(String(job.balance_paisa / 100));
  const [method, setMethod] = useState<PaymentMethod>("cash");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [claim, setClaim] = useState<PaymentClaim | null>(null);
  useEffect(() => {
    listPaymentClaims(job.org_id)
      .then((c) => setClaim(c.find((x) => x.job_id === job.id) ?? null))
      .catch(() => undefined);
  }, [job.org_id, job.id]);
  useEffect(() => {
    getMechanicsTakePayments(job.org_id)
      .then(setMechanicsAllowed)
      .catch(() => undefined);
  }, [job.org_id]);
  const mayPay = canRecordPayment(role, mechanicsAllowed);

  const run = async (fn: () => Promise<boolean>) => {
    setBusy(true);
    setError(null);
    try {
      onDelivered(await fn());
    } catch (e) {
      setError(t(errorKey(e)));
      setBusy(false);
    }
  };
  const udharo = () =>
    run(async () => {
      await moveStatus(job, "delivered");
      return true;
    });
  const payAndDeliver = () => {
    const parsed = paymentSchema.safeParse({ amount, method, note: note || undefined });
    if (!parsed.success) return setError(t(`errors.${parsed.error.issues[0]?.message ?? "generic"}`));
    if (parsed.data.amountPaisa > job.balance_paisa) return setError(t("errors.amount_over_balance"));
    void run(async () => {
      await recordPayment(job, parsed.data);
      await moveStatus(job, "delivered");
      return parsed.data.amountPaisa < job.balance_paisa;
    });
  };
  const typed = rupeesToPaisa(amount);
  const left = typed !== null && typed > 0 && typed < job.balance_paisa ? job.balance_paisa - typed : 0;

  return (
    <Screen title={title} onBack={onCancel}>
      <Card>
        <Row label={t("job.total")} value={formatNpr(job.total_paisa, lang)} />
        {job.paid_paisa > 0 ? <Row label={t("job.paid")} value={formatNpr(job.paid_paisa, lang)} /> : null}
        <Row label={t("deliver.notPaid")} value={formatNpr(job.balance_paisa, lang)} strong />
      </Card>
      {claim ? (
        <Note tone="warn">
          {`${t("claims.said", { amount: formatNpr(claim.amount_paisa, lang), method: t(`claims.methods.${claim.method}`), when: relTime(claim.claimed_at, t, lang) })} ${t("deliver.claimFirst")}`}
        </Note>
      ) : null}
      {paying ? (
        <>
          <Field label={t("job.amount")} value={amount} onChangeText={setAmount} keyboardType="decimal-pad" maxLength={12} autoFocus />
          <Choices label={t("job.method")} options={PAYMENT_METHODS.map((m) => ({ value: m, label: t(`job.methods_pay.${m}`) }))} value={method} onChange={setMethod} />
          <Field label={t("job.payNote")} value={note} onChangeText={setNote} maxLength={200} />
          {left > 0 ? <Note tone="warn">{t("deliver.restUdharo", { amount: formatNpr(left, lang) })}</Note> : null}
          {error ? <Note tone="danger">{error}</Note> : null}
          <Button title={t("deliver.saveDeliver")} onPress={payAndDeliver} busy={busy} />
          <Button variant="link" title={t("common.back")} onPress={() => (setPaying(false), setError(null))} />
        </>
      ) : (
        <>
          <Note>{t("deliver.ask")}</Note>
          {mayPay ? <Button title={t("deliver.payNow")} onPress={() => setPaying(true)} /> : <Note tone="warn">{t("deliver.cannotPay")}</Note>}
          <Button variant="outline" title={t("deliver.udharo")} onPress={() => void udharo()} busy={busy} />
          <Note>{t("deliver.udharoNote")}</Note>
          {error ? <Note tone="danger">{error}</Note> : null}
          <Button variant="link" title={t("common.cancel")} onPress={onCancel} />
        </>
      )}
    </Screen>
  );
}
