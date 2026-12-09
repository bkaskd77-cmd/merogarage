import { canRecordPayment, claimPaymentMethod, formatNpr, PAYMENT_METHODS, paymentSchema, type PaymentMethod, type Role } from "@garage/core";
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { errorKey } from "../lib/errors";
import { relTime, uiLang } from "../lib/format";
import { getMechanicsTakePayments, listPaymentClaims, resolvePaymentClaim, type PaymentClaim } from "../lib/payments";
import { Button, Card, Choices, Field, Note } from "../ui/kit";

/**
 * Job page: the customer says "I have paid" on the link page (eSewa, Khalti or bank). Nothing is recorded until
 * someone who may record payments checks the garage's own account: Received (records it) or Not received.
 */
export function PaymentClaimCard({
  job,
  role,
  onDone,
}: {
  job: { id: string; org_id: string; balance_paisa: number };
  role: Role;
  onDone: () => void;
}) {
  const { t, i18n } = useTranslation();
  const lang = uiLang(i18n.language);
  const [claim, setClaim] = useState<PaymentClaim | null>(null);
  const [mechanicsAllowed, setMechanicsAllowed] = useState(false);
  const [recording, setRecording] = useState(false);
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<PaymentMethod>("qr");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const [claims, mech] = await Promise.all([listPaymentClaims(job.org_id), getMechanicsTakePayments(job.org_id)]);
      const c = claims.find((x) => x.job_id === job.id) ?? null;
      setClaim(c);
      setMechanicsAllowed(mech);
      if (c) {
        setAmount(String(Math.min(c.amount_paisa, Math.max(job.balance_paisa, 0)) / 100));
        setMethod(claimPaymentMethod(c.method));
      }
    } catch {
      // No claim shown when offline; the database still has it.
    }
  }, [job.id, job.org_id, job.balance_paisa]);
  useEffect(() => {
    void load();
  }, [load]);

  if (!claim) return null;
  const mayRecord = canRecordPayment(role, mechanicsAllowed);
  const said = t("claims.said", {
    amount: formatNpr(claim.amount_paisa, lang),
    method: t(`claims.methods.${claim.method}`),
    when: relTime(claim.claimed_at, t, lang),
  });

  const answer = async (received: boolean, record: boolean) => {
    let input;
    if (record) {
      const parsed = paymentSchema.safeParse({ amount, method, note: t("claims.paymentNote", { method: t(`claims.methods.${claim.method}`) }) });
      if (!parsed.success) return setError(t(`errors.${parsed.error.issues[0]?.message ?? "generic"}`));
      if (parsed.data.amountPaisa > job.balance_paisa) return setError(t("errors.amount_over_balance"));
      input = parsed.data;
    }
    setBusy(true);
    setError(null);
    try {
      await resolvePaymentClaim(claim.id, received, input);
      setClaim(null);
      onDone();
    } catch (e) {
      setError(t(errorKey(e)));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <Note tone="warn">{said}</Note>
      {!mayRecord ? (
        <Note>{t("claims.whoChecks")}</Note>
      ) : recording ? (
        <>
          <Field label={t("job.amount")} value={amount} onChangeText={setAmount} keyboardType="decimal-pad" maxLength={12} />
          <Choices label={t("job.method")} options={PAYMENT_METHODS.map((m) => ({ value: m, label: t(`job.methods_pay.${m}`) }))} value={method} onChange={setMethod} />
          {error ? <Note tone="danger">{error}</Note> : null}
          <Button title={t("claims.record")} onPress={() => void answer(true, true)} busy={busy} />
          <Button variant="link" title={t("common.back")} onPress={() => (setRecording(false), setError(null))} />
        </>
      ) : (
        <>
          <Note>{t("claims.check", { method: t(`claims.methods.${claim.method}`) })}</Note>
          {job.balance_paisa > 0 ? (
            <Button title={t("claims.received")} onPress={() => setRecording(true)} />
          ) : (
            <Button title={t("claims.alreadyRecorded")} onPress={() => void answer(true, false)} busy={busy} />
          )}
          <Button variant="outline" title={t("claims.notReceived")} onPress={() => void answer(false, false)} busy={busy} />
          {error ? <Note tone="danger">{error}</Note> : null}
        </>
      )}
    </Card>
  );
}
