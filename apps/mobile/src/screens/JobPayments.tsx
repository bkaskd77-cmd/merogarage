import { can, canRecordPayment, formatNpr, PAYMENT_METHODS, paymentSchema, voidSchema, type PaymentMethod, type Role } from "@garage/core";
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { errorKey } from "../lib/errors";
import { bsDate, relTime, uiLang } from "../lib/format";
import { getMechanicsTakePayments, listJobPayments, recordPayment, voidPayment, type Payment } from "../lib/payments";
import { Button, Card, CardHeader, Choices, Field, LineRow, Note, Row } from "../ui/kit";

type JobMoney = { id: string; org_id: string; status: string; total_paisa: number; paid_paisa: number; balance_paisa: number };

/** Paid / balance, the payment list, record a payment, void (owner/manager). We only record; no money moves. */
export function JobPayments({ job, role, onChanged }: { job: JobMoney; role: Role; onChanged: () => void }) {
  const { t, i18n } = useTranslation();
  const lang = uiLang(i18n.language);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [mechanicsAllowed, setMechanicsAllowed] = useState(false);
  const [form, setForm] = useState<"none" | "pay" | { voiding: Payment }>("none");
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<PaymentMethod>("cash");
  const [note, setNote] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const reload = useCallback(async () => {
    try {
      const [p, m] = await Promise.all([listJobPayments(job.id), getMechanicsTakePayments(job.org_id)]);
      setPayments(p);
      setMechanicsAllowed(m);
    } catch (e) {
      setError(t(errorKey(e)));
    }
  }, [job.id, job.org_id, t]);
  useEffect(() => {
    void reload();
  }, [reload, job.paid_paisa]);

  const mayRecord = canRecordPayment(role, mechanicsAllowed) && job.status !== "cancelled" && job.balance_paisa > 0;
  const mayVoid = can(role, "customer.archive"); // owner/manager

  const openPay = () => {
    setAmount(String(job.balance_paisa / 100));
    setMethod("cash");
    setNote("");
    setError(null);
    setForm("pay");
  };

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      setForm("none");
      onChanged();
      await reload();
    } catch (e) {
      setError(t(errorKey(e)));
    } finally {
      setBusy(false);
    }
  };

  const savePayment = () => {
    const parsed = paymentSchema.safeParse({ amount, method, note: note || undefined });
    if (!parsed.success) return setError(t(`errors.${parsed.error.issues[0]?.message ?? "generic"}`));
    void run(() => recordPayment(job, parsed.data));
  };

  const saveVoid = (p: Payment) => {
    const parsed = voidSchema.safeParse({ reason });
    if (!parsed.success) return setError(t("errors.payment.void_reason"));
    void run(() => voidPayment(p.id, parsed.data.reason));
  };

  if (job.total_paisa <= 0 && payments.length === 0) return null;

  return (
    <Card>
      <CardHeader title={t("job.payments")} />
      <Row label={t("job.paid")} value={formatNpr(job.paid_paisa, lang)} />
      <Row label={t("job.balance")} value={formatNpr(Math.max(job.balance_paisa, 0), lang)} strong />
      {job.balance_paisa < 0 ? <Note tone="danger">{t("job.overpaid", { amount: formatNpr(-job.balance_paisa, lang) })}</Note> : null}

      {form === "pay" ? (
        <>
          <Field label={t("job.amount")} value={amount} onChangeText={setAmount} keyboardType="decimal-pad" maxLength={12} autoFocus />
          <Choices
            label={t("job.method")}
            options={PAYMENT_METHODS.map((m) => ({ value: m, label: t(`job.methods_pay.${m}`) }))}
            value={method}
            onChange={setMethod}
          />
          <Field label={t("job.payNote")} value={note} onChangeText={setNote} maxLength={200} />
          <Note>{t("job.payTip")}</Note>
          {error ? <Note tone="danger">{error}</Note> : null}
          <Button title={t("common.save")} onPress={savePayment} busy={busy} />
          <Button variant="link" title={t("common.cancel")} onPress={() => setForm("none")} />
        </>
      ) : mayRecord ? (
        <Button variant="outline" title={t("job.recordPayment")} onPress={openPay} />
      ) : null}

      {payments.map((p) => {
        const when = Date.now() - Date.parse(p.received_at) < 2 * 86_400_000 ? relTime(p.received_at, t, lang) : bsDate(p.received_at, lang);
        const voiding = typeof form === "object" && form.voiding.id === p.id;
        return (
          <LineRow
            key={p.id}
            title={`${p.voided_at ? "✗ " : ""}${t(`job.methods_pay.${p.method}`)}`}
            subtitle={[when, p.note, p.voided_at ? t("job.voided", { reason: p.void_reason ?? "" }) : ""].filter(Boolean).join(" · ")}
            amount={formatNpr(p.amount_paisa, lang)}
            onPress={mayVoid && !p.voided_at && !voiding ? () => (setReason(""), setError(null), setForm({ voiding: p })) : undefined}
          />
        );
      })}
      {typeof form === "object" ? (
        <>
          <Field label={t("job.voidReason")} value={reason} onChangeText={setReason} maxLength={200} autoFocus />
          {error ? <Note tone="danger">{error}</Note> : null}
          <Button title={t("job.voidPayment")} onPress={() => saveVoid(form.voiding)} busy={busy} />
          <Button variant="link" title={t("common.cancel")} onPress={() => setForm("none")} />
        </>
      ) : null}
      {form === "none" && error ? <Note tone="danger">{error}</Note> : null}
    </Card>
  );
}
