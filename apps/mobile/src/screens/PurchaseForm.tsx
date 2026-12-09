import { addDays, nepalToday, PAID_HOW, PAYMENT_METHODS, partSellerSchema, purchaseDateOk, purchaseSchema, type PaidHow, type PartSellerInput, type PaymentMethod } from "@garage/core";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { errorKey } from "../lib/errors";
import { uiLang } from "../lib/format";
import { saveSeller, updatePart, type JobPart, type PartSeller } from "../lib/parts";
import { addPurchase } from "../lib/purchases";
import { BsDatePicker } from "../ui/BsDatePicker";
import { Button, Choices, Field, Note, Screen } from "../ui/kit";
import { SellerPicker, sellerName } from "./JobParts";

type DatePick = "today" | "yesterday" | "other";

/**
 * Parts desk, Part B1: what the garage paid a seller. Opens when a part arrives (owner, manager, cashier), from
 * "Add cost" under an arrived part, or from a seller's page. Paid in full, on credit (udharo to the seller) or part
 * paid; the credit becomes what the garage owes that seller. Only recorded: no money moves through MeroGarage.
 */
export function PurchaseForm({
  orgId,
  title,
  sellers,
  sellerId,
  part,
  description: startDescription = "",
  qty: startQty = 1,
  later,
  onDone,
}: {
  orgId: string;
  title: string;
  /** The garage's sellers, to pick from (not needed when sellerId is fixed). */
  sellers: PartSeller[];
  /** Fixed seller (from the seller's page). */
  sellerId?: string;
  /** The job's part this cost is for. */
  part?: JobPart;
  description?: string;
  qty?: number;
  /** "Later" instead of "Cancel" (right after a part arrived). */
  later?: boolean;
  /** saved: what it cost in total (paisa), to check the bill price against it. */
  onDone: (saved: boolean, costPaisa?: number) => void;
}) {
  const { t, i18n } = useTranslation();
  const lang = uiLang(i18n.language);
  const [seller, setSeller] = useState(sellerName(sellers, part?.seller_id ?? null) ?? "");
  const [phone, setPhone] = useState("");
  const [description, setDescription] = useState(startDescription);
  const [qty, setQty] = useState(String(startQty));
  const [cost, setCost] = useState("");
  const [paid, setPaid] = useState<PaidHow | undefined>(undefined);
  const [paidNow, setPaidNow] = useState("");
  const [method, setMethod] = useState<PaymentMethod>("cash");
  const [datePick, setDatePick] = useState<DatePick>("today");
  const [otherDate, setOtherDate] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    const today = nepalToday();
    const boughtOn = datePick === "today" ? today : datePick === "yesterday" ? addDays(today, -1) : otherDate;
    if (!boughtOn || !purchaseDateOk(boughtOn)) return setError(t("errors.purchase_date_invalid"));
    if (!paid) return setError(t("errors.purchase.paid"));
    const q = Number(qty.replace(",", "."));
    if (!Number.isFinite(q)) return setError(t("errors.purchase.qty"));
    const parsed = purchaseSchema.safeParse({ description, qty: q, cost, paid, paidNow, method, boughtOn });
    if (!parsed.success) return setError(t(`errors.${parsed.error.issues[0]?.message ?? "generic"}`));
    let newSeller: PartSellerInput | null = null;
    if (!sellerId) {
      const sel = partSellerSchema.safeParse({ name: seller, phone });
      if (!sel.success) return setError(t(`errors.${sel.error.issues[0]?.message ?? "generic"}`));
      newSeller = sel.data;
    }
    setBusy(true);
    setError(null);
    try {
      const sid = sellerId ?? (await saveSeller(orgId, newSeller!));
      await addPurchase(orgId, sid, part?.id ?? null, parsed.data);
      // A part got without an order: remember where it came from (extra; the cost is already saved).
      if (part && !part.seller_id) await updatePart(part.id, { seller_id: sid }).catch(() => undefined);
      onDone(true, parsed.data.costPaisa);
    } catch (e) {
      setError(t(errorKey(e)));
      setBusy(false);
    }
  };

  return (
    <Screen title={title} onBack={() => onDone(false)}>
      {sellerId ? null : <SellerPicker label={t("purchase.seller")} sellers={sellers} name={seller} onName={setSeller} phone={phone} onPhone={setPhone} />}
      <Field label={t("purchase.description")} value={description} onChangeText={setDescription} maxLength={120} />
      <Field label={t("purchase.qty")} value={qty} onChangeText={setQty} keyboardType="decimal-pad" maxLength={6} />
      <Field label={t("purchase.cost")} value={cost} onChangeText={setCost} keyboardType="decimal-pad" maxLength={12} />
      <Choices label={t("purchase.paidHow")} options={PAID_HOW.map((p) => ({ value: p, label: t(`purchase.paid.${p}`) }))} value={paid} onChange={setPaid} />
      {paid === "part" ? <Field label={t("purchase.paidNow")} value={paidNow} onChangeText={setPaidNow} keyboardType="decimal-pad" maxLength={12} /> : null}
      {paid === "full" || paid === "part" ? (
        <Choices label={t("job.method")} options={PAYMENT_METHODS.map((m) => ({ value: m, label: t(`job.methods_pay.${m}`) }))} value={method} onChange={setMethod} />
      ) : null}
      <Choices
        label={t("purchase.date")}
        options={(["today", "yesterday", "other"] as const).map((d) => ({ value: d, label: t(`purchase.dates.${d}`) }))}
        value={datePick}
        onChange={setDatePick}
      />
      {datePick === "other" ? <BsDatePicker value={otherDate} onChange={setOtherDate} lang={lang} /> : null}
      <Note>{t("purchase.privacy")}</Note>
      {error ? <Note tone="danger">{error}</Note> : null}
      <Button title={t("common.save")} onPress={() => void save()} busy={busy} />
      <Button variant="link" title={later ? t("parts.skip") : t("common.cancel")} onPress={() => onDone(false)} />
    </Screen>
  );
}
