import {
  canRecordPayment,
  deliveryChecks,
  formatNpr,
  hasDriveBattery,
  PAYMENT_METHODS,
  paymentSchema,
  rupeesToPaisa,
  type DeliveryCheck,
  type PaymentMethod,
  type Role,
} from "@garage/core";
import { Fragment, useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { BackHandler, Platform } from "react-native";
import { listJobBattery } from "../lib/battery";
import { errorKey } from "../lib/errors";
import { relTime, uiLang } from "../lib/format";
import { moveStatus } from "../lib/jobs";
import type { JobPart } from "../lib/parts";
import { getMechanicsTakePayments, listPaymentClaims, recordPayment, type PaymentClaim } from "../lib/payments";
import { listJobPhotos, pickPhoto, uploadJobPhoto } from "../lib/photos";
import { Button, Card, CardHeader, Choices, Field, Note, Row, Screen } from "../ui/kit";

type DeliverJob = Parameters<typeof moveStatus>[0] & {
  org_id: string;
  total_paisa: number;
  paid_paisa: number;
  balance_paisa: number;
};
type DeliverLine = { id: string; kind: string; description: string; unit_price_paisa: number; part_source?: string | null };

/**
 * The delivery screen (owner, 9 Dec 2026): one clear place instead of pop-ups.
 * 1. Check first: parts not on the bill, parts at Rs 0, no photo of the finished work, EV battery health. Each has
 *    its own button; none blocks delivery.
 * 2. Money: fully paid → Deliver. Money open → "Paid now" (cash/QR/bank; part is fine, the rest stays udharo) or
 *    "Deliver on udharo". Nothing becomes udharo by accident. We only record; no money moves through MeroGarage.
 * Back (the arrow or the phone's back button) returns to the job.
 */
export function DeliverForm({
  job,
  role,
  title,
  fuel,
  lines,
  parts,
  onCancel,
  onDelivered,
  onBillPart,
  onPrice,
  onBattery,
}: {
  job: DeliverJob;
  role: Role;
  title: string;
  fuel: string | null | undefined;
  lines: DeliverLine[];
  parts: JobPart[];
  onCancel: () => void;
  /** onUdharo: delivered with a balance left. */
  onDelivered: (onUdharo: boolean) => void;
  onBillPart: (p: JobPart) => void;
  onPrice: (lineId: string) => void;
  onBattery: () => void;
}) {
  const { t, i18n } = useTranslation();
  const lang = uiLang(i18n.language);
  const [mechanicsAllowed, setMechanicsAllowed] = useState(false);
  const [checks, setChecks] = useState<DeliveryCheck[] | null>(null);
  const [photoSaved, setPhotoSaved] = useState(false);
  const [claim, setClaim] = useState<PaymentClaim | null>(null);
  const [paying, setPaying] = useState(false);
  const [amount, setAmount] = useState(String(job.balance_paisa / 100));
  const [method, setMethod] = useState<PaymentMethod>("cash");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (Platform.OS === "web") return; // no hardware back button on web
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      onCancel();
      return true;
    });
    return () => sub.remove();
  }, [onCancel]);

  const loadChecks = useCallback(async () => {
    const [photos, battery] = await Promise.all([
      listJobPhotos(job.id).catch(() => null),
      hasDriveBattery(fuel) ? listJobBattery(job.id).catch(() => null) : Promise.resolve([]),
    ]);
    setChecks(photos && battery ? deliveryChecks({ fuel, hasAfterPhoto: photos.some((p) => p.kind === "after"), hasBatteryReading: battery.length > 0 }) : []);
  }, [job.id, fuel]);
  useEffect(() => {
    void loadChecks();
    getMechanicsTakePayments(job.org_id)
      .then(setMechanicsAllowed)
      .catch(() => undefined);
    listPaymentClaims(job.org_id)
      .then((c) => setClaim(c.find((x) => x.job_id === job.id) ?? null))
      .catch(() => undefined);
  }, [loadChecks, job.org_id, job.id]);

  const mayPay = canRecordPayment(role, mechanicsAllowed);
  // Parts the garage got but would not charge: arrived without a line, or on a part line still at Rs 0.
  const unbilled = parts.filter((p) => !p.line_id && p.status === "arrived");
  const zeroPrice = lines.filter(
    (l) => l.kind === "part" && l.unit_price_paisa === 0 && l.part_source !== "customer_brought" && parts.some((p) => p.line_id === l.id),
  );
  const anyCheck = unbilled.length > 0 || zeroPrice.length > 0 || (checks?.length ?? 0) > 0;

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
  const deliverOnly = () =>
    run(async () => {
      await moveStatus(job, "delivered");
      return job.balance_paisa > 0;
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
  const photo = async (source: "camera" | "library") => {
    setError(null);
    try {
      const picked = await pickPhoto(source);
      if (picked === "denied") return setError(t("errors.camera_permission"));
      if (!picked) return;
      setBusy(true);
      await uploadJobPhoto(job, picked, "after");
      setPhotoSaved(true);
      await loadChecks();
    } catch (e) {
      setError(t(errorKey(e)));
    } finally {
      setBusy(false);
    }
  };
  const typed = rupeesToPaisa(amount);
  const left = typed !== null && typed > 0 && typed < job.balance_paisa ? job.balance_paisa - typed : 0;

  return (
    <Screen title={title} onBack={onCancel}>
      {anyCheck ? (
        <Card>
          <CardHeader title={t("deliver.checkTitle")} />
          {unbilled.map((p) => (
            <Fragment key={p.id}>
              <Note tone="warn">{t("deliver.unbilled", { name: p.name })}</Note>
              <Button variant="outline" title={t("deliver.addToBill", { name: p.name })} onPress={() => onBillPart(p)} />
            </Fragment>
          ))}
          {zeroPrice.map((l) => (
            <Fragment key={l.id}>
              <Note tone="warn">{t("deliver.zeroPrice", { name: l.description })}</Note>
              <Button variant="outline" title={t("deliver.addPrice")} onPress={() => onPrice(l.id)} />
            </Fragment>
          ))}
          {checks?.includes("after_photo") ? (
            <>
              <Note tone="warn">{t("deliver.noPhoto")}</Note>
              <Button variant="outline" title={t("deliver.takePhoto")} onPress={() => void photo("camera")} busy={busy} />
              <Button variant="link" title={t("deliver.fromGallery")} onPress={() => void photo("library")} />
            </>
          ) : null}
          {checks?.includes("battery") ? (
            <>
              <Note tone="warn">{t("deliver.noBattery")}</Note>
              <Button variant="outline" title={t("deliver.writeBattery")} onPress={onBattery} />
            </>
          ) : null}
          <Note>{t("deliver.checksNote")}</Note>
        </Card>
      ) : null}
      {photoSaved && !checks?.includes("after_photo") ? <Note tone="ok">{t("deliver.photoSaved")}</Note> : null}

      <Card>
        <Row label={t("job.total")} value={formatNpr(job.total_paisa, lang)} />
        {job.paid_paisa > 0 ? <Row label={t("job.paid")} value={formatNpr(job.paid_paisa, lang)} /> : null}
        {job.balance_paisa > 0 ? <Row label={t("deliver.notPaid")} value={formatNpr(job.balance_paisa, lang)} strong /> : null}
        {claim ? (
          <Note tone="warn">
            {`${t("claims.said", { amount: formatNpr(claim.amount_paisa, lang), method: t(`claims.methods.${claim.method}`), when: relTime(claim.claimed_at, t, lang) })} ${t("deliver.claimFirst")}`}
          </Note>
        ) : null}
        {job.balance_paisa <= 0 ? (
          <>
            <Note tone="ok">{t("deliver.fullyPaid")}</Note>
            {error ? <Note tone="danger">{error}</Note> : null}
            <Button title={t("deliver.deliverNow")} onPress={() => void deliverOnly()} busy={busy} />
          </>
        ) : paying ? (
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
            <Button variant="outline" title={t("deliver.udharo")} onPress={() => void deliverOnly()} busy={busy} />
            <Note>{t("deliver.udharoNote")}</Note>
            {error ? <Note tone="danger">{error}</Note> : null}
          </>
        )}
      </Card>
      <Button variant="link" title={t("common.cancel")} onPress={onCancel} />
    </Screen>
  );
}
