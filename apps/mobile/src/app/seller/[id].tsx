import {
  can,
  canSeeCosts,
  formatNpr,
  PAYMENT_METHODS,
  paymentSchema,
  SELLER_SELLS,
  sellerEditSchema,
  toNepaliDigits,
  voidSchema,
  whatsappUrl,
  type PaymentMethod,
  type SellerSells,
} from "@garage/core";
import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, Alert, Linking } from "react-native";
import { errorKey } from "../../lib/errors";
import { bsDate, nationalPhone, uiLang } from "../../lib/format";
import { useOnlineAgain } from "../../lib/net";
import {
  getSeller,
  LEDGER_PAGE,
  paySeller,
  sellerBalance,
  sellerLedger,
  updateSeller,
  voidSellerEntry,
  type LedgerRow,
  type SellerFull,
} from "../../lib/purchases";
import { PurchaseForm } from "../../screens/PurchaseForm";
import { useGarage } from "../../state/session";
import { Button, Card, CardHeader, Choices, Field, IconButton, LineRow, MultiChoices, Note, Row, Screen } from "../../ui/kit";

type Form = "none" | "edit" | "pay" | "buy" | { voiding: LedgerRow };

/**
 * One seller: contact (call, WhatsApp), area and what they sell, for everyone. Owner, manager and cashier also see
 * what the garage owes, pay the seller (never more than owed), add a purchase and see the history. Owner and manager
 * cancel a wrong entry with a reason; nothing is deleted.
 */
export default function SellerPage() {
  const { t, i18n } = useTranslation();
  const lang = uiLang(i18n.language);
  const { id } = useLocalSearchParams<{ id: string }>();
  const garage = useGarage();
  const online = useOnlineAgain();
  const costs = !!garage && canSeeCosts(garage.role);
  const mayVoid = !!garage && can(garage.role, "customer.archive"); // owner/manager
  const [s, setS] = useState<SellerFull | null | undefined>(undefined);
  const [due, setDue] = useState(0);
  const [rows, setRows] = useState<LedgerRow[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [form, setForm] = useState<Form>("none");
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<PaymentMethod>("cash");
  const [note, setNote] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const num = (n: number) => (lang === "ne" ? toNepaliDigits(String(n)) : String(n));

  const reload = useCallback(async () => {
    try {
      const seller = await getSeller(id);
      setS(seller);
      if (seller && costs) {
        const [b, l] = await Promise.all([sellerBalance(id), sellerLedger(id, 0)]);
        setDue(b);
        setRows(l);
        setHasMore(l.length === LEDGER_PAGE);
      }
    } catch (e) {
      setError(t(errorKey(e)));
      setS((cur) => cur ?? null);
    }
  }, [id, costs, t]);
  useEffect(() => {
    void reload();
  }, [reload, online]);

  const more = async () => {
    try {
      const page = await sellerLedger(id, rows.length);
      setRows((prev) => [...prev, ...page]);
      setHasMore(page.length === LEDGER_PAGE);
    } catch (e) {
      setError(t(errorKey(e)));
    }
  };

  if (s === undefined) return <ActivityIndicator style={{ flex: 1 }} size="large" />;
  if (s === null || !garage) {
    return (
      <Screen title={t("sellers.title")}>
        <Note tone="danger">{error ?? t("errors.notFound")}</Note>
      </Screen>
    );
  }
  const back = async () => {
    setForm("none");
    setError(null);
    await reload();
  };
  if (form === "edit") return <EditSeller seller={s} onDone={() => void back()} />;
  if (form === "buy") {
    return <PurchaseForm orgId={garage.orgId} title={t("sellers.addPurchase")} sellers={[]} sellerId={s.id} onDone={() => void back()} />;
  }

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      await back();
    } catch (e) {
      setError(t(errorKey(e)));
    } finally {
      setBusy(false);
    }
  };
  const openPay = () => {
    setAmount(String(due / 100));
    setMethod("cash");
    setNote("");
    setError(null);
    setForm("pay");
  };
  const savePay = () => {
    const parsed = paymentSchema.safeParse({ amount, method, note: note || undefined });
    if (!parsed.success) return setError(t(`errors.${parsed.error.issues[0]?.message ?? "generic"}`));
    if (parsed.data.amountPaisa > due) return setError(t("errors.amount_over_due"));
    void run(() => paySeller(garage.orgId, s.id, parsed.data));
  };
  const saveVoid = (r: LedgerRow) => {
    const parsed = voidSchema.safeParse({ reason });
    if (!parsed.success) return setError(t("errors.payment.void_reason"));
    void run(() => voidSellerEntry(r.kind, r.id, parsed.data.reason));
  };
  const whatsapp = () => {
    if (s.phone) Linking.openURL(whatsappUrl(s.phone, "")).catch(() => setError(t("reminders.noWhatsapp")));
  };
  const tapRow = (r: LedgerRow) => {
    const openJob = r.job_id ? { text: t("sellers.openJob"), onPress: () => router.push({ pathname: "/job/[id]", params: { id: r.job_id! } }) } : null;
    const cancel = mayVoid && !r.voided ? { text: t("sellers.cancelEntry"), onPress: () => (setReason(""), setError(null), setForm({ voiding: r })) } : null;
    if (!openJob && !cancel) return;
    Alert.alert(r.description ?? t("sellers.payment"), "", [{ text: t("common.close"), style: "cancel" }, ...[openJob, cancel].filter((b): b is NonNullable<typeof b> => b !== null)]);
  };

  const rowText = (r: LedgerRow) => {
    const x = r.voided ? "✗ " : "";
    if (r.kind === "payment") {
      return {
        title: `${x}${t("sellers.payment")} · ${r.method ? t(`job.methods_pay.${r.method}`) : ""}`,
        subtitle: [bsDate(r.on_date, lang), r.description ?? "", r.voided ? t("sellers.cancelled", { reason: r.void_reason ?? "" }) : ""],
        amount: `− ${formatNpr(r.amount_paisa, lang)}`,
      };
    }
    const paidNow = r.paid_now_paisa ?? 0;
    return {
      title: `${x}${r.description ?? ""}${r.qty && r.qty !== 1 ? ` × ${num(r.qty)}` : ""}`,
      subtitle: [
        bsDate(r.on_date, lang),
        r.job_number ? t("parts.jobNo", { n: num(r.job_number) }) : "",
        paidNow >= r.amount_paisa ? t("purchase.paid.full") : paidNow > 0 ? t("sellers.paidNow", { amount: formatNpr(paidNow, lang) }) : t("purchase.paid.credit"),
        r.voided ? t("sellers.cancelled", { reason: r.void_reason ?? "" }) : "",
      ],
      amount: formatNpr(r.amount_paisa, lang),
    };
  };

  return (
    <Screen
      title={s.name}
      subtitle={s.phone ? nationalPhone(s.phone) : undefined}
      right={s.phone ? <IconButton icon="phone" label={`${t("customer.call")} ${nationalPhone(s.phone)}`} onPress={() => void Linking.openURL(`tel:${s.phone}`)} /> : undefined}
    >
      {form === "none" && error ? <Note tone="danger">{error}</Note> : null}

      {costs ? (
        <Card>
          <CardHeader title={t("sellers.owed")} />
          <Row label={t("sellers.owedNow")} value={formatNpr(Math.max(due, 0), lang)} strong />
          {form === "pay" ? (
            <>
              <Field label={t("job.amount")} value={amount} onChangeText={setAmount} keyboardType="decimal-pad" maxLength={12} autoFocus />
              <Choices label={t("job.method")} options={PAYMENT_METHODS.map((m) => ({ value: m, label: t(`job.methods_pay.${m}`) }))} value={method} onChange={setMethod} />
              <Field label={t("job.payNote")} value={note} onChangeText={setNote} maxLength={200} />
              <Note>{t("sellers.payTip")}</Note>
              {error ? <Note tone="danger">{error}</Note> : null}
              <Button title={t("common.save")} onPress={savePay} busy={busy} />
              <Button variant="link" title={t("common.cancel")} onPress={() => setForm("none")} />
            </>
          ) : (
            <>
              {due > 0 ? <Button title={t("sellers.pay")} onPress={openPay} /> : null}
              <Button variant="outline" title={t("sellers.addPurchase")} onPress={() => setForm("buy")} />
            </>
          )}
        </Card>
      ) : null}

      <Card>
        <CardHeader title={t("sellers.details")} action={{ label: t("common.edit"), onPress: () => setForm("edit") }} />
        {s.phone ? <Button variant="outline" title={t("sellers.whatsapp")} onPress={whatsapp} /> : <Note>{t("sellers.noPhone")}</Note>}
        {s.area ? <Row label={t("sellers.area")} value={s.area} /> : null}
        {s.sells.length > 0 ? <Row label={t("sellers.sells")} value={s.sells.map((k) => t(`sellers.kinds.${k}`)).join(", ")} /> : null}
        {s.notes ? <Note>{s.notes}</Note> : null}
      </Card>

      {costs ? (
        <Card>
          <CardHeader title={t("sellers.history")} />
          {rows.length === 0 ? <Note>{t("sellers.noHistory")}</Note> : null}
          {rows.map((r) => {
            const x = rowText(r);
            return <LineRow key={r.id} title={x.title} subtitle={x.subtitle.filter(Boolean).join(" · ")} amount={x.amount} onPress={() => tapRow(r)} />;
          })}
          {typeof form === "object" ? (
            <>
              <Field label={t("sellers.cancelReason")} value={reason} onChangeText={setReason} maxLength={200} autoFocus />
              {error ? <Note tone="danger">{error}</Note> : null}
              <Button title={t("sellers.cancelEntry")} onPress={() => saveVoid(form.voiding)} busy={busy} />
              <Button variant="link" title={t("common.cancel")} onPress={() => setForm("none")} />
            </>
          ) : null}
          {hasMore ? <Button variant="link" title={t("common.loadMore")} onPress={() => void more()} /> : null}
        </Card>
      ) : null}
    </Screen>
  );
}

function EditSeller({ seller, onDone }: { seller: SellerFull; onDone: () => void }) {
  const { t } = useTranslation();
  const [name, setName] = useState(seller.name);
  const [phone, setPhone] = useState(seller.phone ? nationalPhone(seller.phone) : "");
  const [area, setArea] = useState(seller.area ?? "");
  const [notes, setNotes] = useState(seller.notes ?? "");
  const [sells, setSells] = useState<SellerSells[]>(seller.sells);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    const parsed = sellerEditSchema.safeParse({ name, phone, area, notes, sells });
    if (!parsed.success) return setError(t(`errors.${parsed.error.issues[0]?.message ?? "generic"}`));
    setBusy(true);
    setError(null);
    try {
      await updateSeller(seller.id, parsed.data);
      onDone();
    } catch (e) {
      setError(t(errorKey(e)));
      setBusy(false);
    }
  };

  return (
    <Screen title={t("sellers.edit")} onBack={onDone}>
      <Field label={t("parts.sellerName")} value={name} onChangeText={setName} maxLength={80} />
      <Field label={t("parts.sellerPhone")} value={phone} onChangeText={setPhone} keyboardType="phone-pad" maxLength={14} />
      <Field label={t("sellers.area")} value={area} onChangeText={setArea} maxLength={60} />
      <MultiChoices
        label={t("sellers.sells")}
        options={SELLER_SELLS.map((k) => ({ value: k, label: t(`sellers.kinds.${k}`) }))}
        values={sells}
        onToggle={(k) => setSells((cur) => (cur.includes(k) ? cur.filter((x) => x !== k) : [...cur, k]))}
      />
      <Field label={t("common.notes")} value={notes} onChangeText={setNotes} maxLength={200} multiline />
      {error ? <Note tone="danger">{error}</Note> : null}
      <Button title={t("common.save")} onPress={() => void save()} busy={busy} />
      <Button variant="link" title={t("common.cancel")} onPress={onDone} />
    </Screen>
  );
}
