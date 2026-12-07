import {
  comparePartsForList,
  EXPECTED_PICKS,
  expectedOnFor,
  isOpenPart,
  isOpenStatus,
  MAX_PARTS_PER_JOB,
  PART_QUALITIES,
  partIsLate,
  partOrderSchema,
  partRequestSchema,
  partsAskMessage,
  partSellerSchema,
  toNepaliDigits,
  type AskTemplates,
  type JobStatus,
  type PartQuality,
  type PartSource,
  type VehicleAttributes,
} from "@garage/core";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Alert, Share } from "react-native";
import { errorKey } from "../lib/errors";
import { bsDate, nationalPhone, uiLang } from "../lib/format";
import { addPart, garagePhone, listJobParts, listSellers, recordAsks, removePart, saveSeller, updatePart, type JobPart, type PartSeller } from "../lib/parts";
import { BsDatePicker } from "../ui/BsDatePicker";
import { Button, Card, CardHeader, Check, Choices, Field, LineRow, Note } from "../ui/kit";

/** What the job page's line form starts with when an arrived part becomes a work line. */
export type PartLinePreset = { description: string; qty: number; partNumber?: string; seller?: string; source?: PartSource };

type PartsJob = {
  id: string;
  org_id: string;
  status: JobStatus;
  asset: { attributes: Partial<VehicleAttributes> } | null;
  customer: { name: string } | null;
};
type Panel = { kind: "none" } | { kind: "add" } | { kind: "asked"; partIds: string[]; saved: number } | { kind: "order"; part: JobPart };
type ExpectedPick = "p0" | "p1" | "p3" | "p7" | "other";

const QUALITY_SOURCE: Record<PartQuality, PartSource> = { genuine: "genuine_dealer", local: "local_seller", used: "used" };
const MAX_SELLER_CHIPS = 8;

/**
 * Parts desk, Part A: the parts this job still needs. The garage asks sellers from its own phone (the app only writes the
 * message), then records whom it asked, the order and the expected date. Needs internet to change, like payments.
 */
export function JobParts({
  job,
  garageName,
  onSetWaiting,
  onAddLine,
}: {
  job: PartsJob;
  garageName: string;
  /** Given only when this person may move the job to "Waiting parts". */
  onSetWaiting?: () => void;
  onAddLine: (p: PartLinePreset) => void;
}) {
  const { t, i18n } = useTranslation();
  const lang = uiLang(i18n.language);
  const [parts, setParts] = useState<JobPart[]>([]);
  const [sellers, setSellers] = useState<PartSeller[]>([]);
  const [panel, setPanel] = useState<Panel>({ kind: "none" });
  const [sel, setSel] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // add
  const [name, setName] = useState("");
  const [qty, setQty] = useState("1");
  const [partNo, setPartNo] = useState("");
  // ask
  const [withChassis, setWithChassis] = useState(false);
  // seller (asked whom / ordered from)
  const [sellerName, setSellerName] = useState("");
  const [sellerPhone, setSellerPhone] = useState("");
  // order
  const [pick, setPick] = useState<ExpectedPick>("p1");
  const [otherDate, setOtherDate] = useState<string | null>(null);
  const [quality, setQuality] = useState<PartQuality | undefined>(undefined);

  const loadSellers = useCallback(() => listSellers(job.org_id).then(setSellers).catch(() => undefined), [job.org_id]);
  const reload = useCallback(async () => {
    try {
      const rows = await listJobParts(job.id);
      setParts(rows);
      if (rows.some((p) => p.seller_id || p.asks.length > 0)) void loadSellers();
    } catch (e) {
      setError(t(errorKey(e)));
    }
  }, [job.id, t, loadSellers]);
  // Also when the job moves: closing it turns parts not yet ordered into "not needed".
  useEffect(() => {
    void reload();
  }, [reload, job.status]);

  const run = async (f: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await f();
    } catch (e) {
      setError(t(errorKey(e)));
    } finally {
      setBusy(false);
    }
  };
  const invalid = (key: string | undefined) => setError(t(`errors.${key ?? "generic"}`));
  const close = () => {
    setPanel({ kind: "none" });
    setSellerName("");
    setSellerPhone("");
    setError(null);
  };

  const open = isOpenStatus(job.status);
  const num = (n: number) => (lang === "ne" ? toNepaliDigits(String(n)) : String(n));
  const sellerOf = (id: string | null) => (id ? sellers.find((s) => s.id === id)?.name : undefined);
  const toAsk = parts.filter((p) => p.status === "to_get" || p.status === "asked");
  const ordered = parts.filter((p) => p.status === "ordered");
  const byList = comparePartsForList(new Date());
  const sorted = [...parts].sort((x, y) => Number(isOpenPart(y.status)) - Number(isOpenPart(x.status)) || byList(x, y));
  const a = job.asset?.attributes ?? {};
  const vehicleName = [a.make, a.model].filter(Boolean).join(" ") || (a.kind && a.kind !== "other" ? t(`vehicle.kinds.${a.kind}`) : t("parts.aVehicle"));

  // ---------------------------------------------------------------- add
  const add = () => {
    const parsed = partRequestSchema.safeParse({ name, qty: Number(qty) || 0, partNumber: partNo });
    if (!parsed.success) return invalid(parsed.error.issues[0]?.message);
    void run(async () => {
      await addPart(job.org_id, job.id, parsed.data);
      setName("");
      setQty("1");
      setPartNo("");
      close();
      await reload();
    });
  };

  // ---------------------------------------------------------------- ask sellers (shared from the garage's phone)
  const ask = () =>
    run(async () => {
      const phone = await garagePhone(job.org_id).catch(() => null);
      const T: AskTemplates = {
        intro: t("parts.askIntro"),
        vehicleUnknown: vehicleName,
        fuel: Object.fromEntries(["petrol", "electric", "diesel", "hybrid"].map((f) => [f, t(`vehicle.fuels.${f}`).replace(/\s*\(.*\)$/, "")])),
        chassis: t("parts.askChassis"),
        partNo: t("parts.askPartNo"),
        outro: t("parts.askOutro"),
      };
      const message = partsAskMessage(
        {
          lang,
          garage: garageName,
          garagePhone: phone ? nationalPhone(phone) : null,
          vehicle: { make: a.make, model: a.model, fuel: a.fuel, chassis_no: a.chassis_no },
          parts: toAsk,
          includeChassis: withChassis,
        },
        T,
      );
      await Share.share({ message });
      void loadSellers();
      setPanel({ kind: "asked", partIds: toAsk.map((p) => p.id), saved: 0 });
    });

  const saveAsked = (partIds: string[], saved: number) => {
    const parsed = partSellerSchema.safeParse({ name: sellerName, phone: sellerPhone });
    if (!parsed.success) return invalid(parsed.error.issues[0]?.message);
    void run(async () => {
      const id = await saveSeller(job.org_id, parsed.data);
      await recordAsks(partIds, id);
      setSellerName("");
      setSellerPhone("");
      setPanel({ kind: "asked", partIds, saved: saved + 1 });
      await Promise.all([reload(), loadSellers()]);
    });
  };

  // ---------------------------------------------------------------- order, arrived, not needed, remove
  const startOrder = (p: JobPart) => {
    setSel(null);
    setPick("p1");
    setOtherDate(p.expected_on);
    setQuality(p.quality ?? undefined);
    const askedOnce = p.asks.length === 1 ? sellerOf(p.asks[0]!.seller_id) : undefined;
    setSellerName(sellerOf(p.seller_id) ?? askedOnce ?? "");
    setSellerPhone("");
    void loadSellers();
    setPanel({ kind: "order", part: p });
  };

  const saveOrder = (p: JobPart) => {
    const expectedOn = pick === "other" ? otherDate : expectedOnFor(Number(pick.slice(1)));
    const order = partOrderSchema.safeParse({ expectedOn, quality });
    if (!order.success) return setError(t("errors.expected_invalid"));
    const seller = sellerName.trim() ? partSellerSchema.safeParse({ name: sellerName }) : null;
    if (seller && !seller.success) return invalid(seller.error.issues[0]?.message);
    const wasOrdered = p.status === "ordered";
    void run(async () => {
      const sellerId = seller?.success ? await saveSeller(job.org_id, seller.data) : null;
      await updatePart(p.id, { status: "ordered", expected_on: order.data.expectedOn, seller_id: sellerId, quality: order.data.quality ?? null });
      close();
      await Promise.all([reload(), loadSellers()]);
      if (!wasOrdered && onSetWaiting && (job.status === "received" || job.status === "working")) {
        Alert.alert(t("parts.setWaiting"), "", [
          { text: t("common.cancel"), style: "cancel" },
          { text: t("parts.setWaitingYes"), onPress: onSetWaiting },
        ]);
      }
    });
  };

  const arrived = (p: JobPart) =>
    run(async () => {
      await updatePart(p.id, { status: "arrived" });
      setSel(null);
      await reload();
      if (!open) return;
      const preset: PartLinePreset = {
        description: p.name,
        qty: p.qty,
        partNumber: p.part_number ?? undefined,
        seller: sellerOf(p.seller_id),
        source: p.quality ? QUALITY_SOURCE[p.quality] : undefined,
      };
      Alert.alert(t("parts.addLine", { name: p.name }), "", [
        { text: t("parts.skip"), style: "cancel" },
        { text: t("parts.addLineYes"), onPress: () => onAddLine(preset) },
      ]);
    });

  const notNeeded = (p: JobPart) =>
    run(async () => {
      await updatePart(p.id, { status: "not_needed" });
      setSel(null);
      await reload();
    });

  const remove = (p: JobPart) =>
    Alert.alert(t("parts.removeConfirm"), p.name, [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("parts.remove"),
        style: "destructive",
        onPress: () =>
          void run(async () => {
            await removePart(p.id);
            setSel(null);
            await reload();
          }),
      },
    ]);

  const tellCustomer = () =>
    run(async () => {
      const latest = ordered.map((p) => p.expected_on ?? "").sort().at(-1) ?? "";
      const message = t("parts.customerMessage", {
        name: job.customer?.name.split(" ")[0] ?? "",
        vehicle: vehicleName,
        parts: ordered.map((p) => p.name).join(", "),
        date: latest ? bsDate(latest, lang) : "",
        garage: garageName,
      });
      await Share.share({ message });
    });

  // ---------------------------------------------------------------- view
  const sellerField = (withPhone: boolean, label: string) => {
    const q = sellerName.trim().toLowerCase();
    const match = sellers.find((s) => s.name.toLowerCase() === q);
    const chips = sellers.filter((s) => !q || s.name.toLowerCase().includes(q)).slice(0, MAX_SELLER_CHIPS);
    return (
      <>
        <Field label={label} value={sellerName} onChangeText={setSellerName} maxLength={80} />
        {chips.length > 0 ? (
          <Choices
            label={t("parts.sellerBook")}
            options={chips.map((s) => ({ value: s.id, label: s.name }))}
            value={match?.id}
            onChange={(id) => setSellerName(sellers.find((s) => s.id === id)?.name ?? "")}
          />
        ) : null}
        {withPhone && !match?.phone ? (
          <Field label={t("parts.sellerPhone")} value={sellerPhone} onChangeText={setSellerPhone} keyboardType="phone-pad" maxLength={14} />
        ) : null}
      </>
    );
  };

  const subtitle = (p: JobPart) => {
    const askedNames = [...new Set(p.asks.map((x) => sellerOf(x.seller_id)).filter(Boolean))].join(", ");
    return [
      p.expected_on && p.status === "ordered" ? t("parts.expected", { date: bsDate(p.expected_on, lang) }) : "",
      p.status === "ordered" || p.status === "arrived" ? (sellerOf(p.seller_id) ? t("parts.from", { seller: sellerOf(p.seller_id) }) : "") : "",
      p.status === "asked" && askedNames ? t("parts.askedWho", { names: askedNames }) : "",
      p.quality ? t(`parts.qualities.${p.quality}`) : "",
      p.part_number ?? "",
    ]
      .filter(Boolean)
      .join(" · ");
  };

  const actions = (p: JobPart) => {
    const before = p.status === "to_get" || p.status === "asked";
    return (
      <>
        {open && (before || p.status === "ordered") ? (
          <Button variant="outline" title={p.status === "ordered" ? t("parts.changeDate") : t("parts.order")} onPress={() => startOrder(p)} />
        ) : null}
        {isOpenPart(p.status) ? <Button variant="outline" title={t("parts.arrived")} onPress={() => void arrived(p)} busy={busy} /> : null}
        {isOpenPart(p.status) ? <Button variant="link" title={t("parts.notNeeded")} onPress={() => void notNeeded(p)} /> : null}
        {before ? <Button variant="link" title={t("parts.remove")} onPress={() => remove(p)} /> : null}
      </>
    );
  };

  if (panel.kind === "none" && parts.length === 0 && !open) return null;

  return (
    <Card>
      <CardHeader
        title={t("parts.title")}
        action={open && panel.kind === "none" && parts.length < MAX_PARTS_PER_JOB ? { label: t("parts.add"), onPress: () => setPanel({ kind: "add" }) } : undefined}
      />
      {parts.length === 0 && panel.kind === "none" ? <Note>{t("parts.none")}</Note> : null}
      {sorted.map((p) => (
        <PartRow
          key={p.id}
          title={`${p.name}${p.qty !== 1 ? ` × ${num(p.qty)}` : ""}`}
          subtitle={subtitle(p)}
          status={partIsLate(p) ? `⚠ ${t("parts.late")}` : t(`parts.statuses.${p.status}`)}
          onPress={panel.kind === "none" && isOpenPart(p.status) ? () => setSel(sel === p.id ? null : p.id) : undefined}
        >
          {sel === p.id && panel.kind === "none" ? actions(p) : null}
        </PartRow>
      ))}

      {panel.kind === "add" ? (
        <>
          <Field label={t("parts.name")} value={name} onChangeText={setName} maxLength={80} autoFocus />
          <Field label={t("parts.qty")} value={qty} onChangeText={setQty} keyboardType="number-pad" maxLength={3} />
          <Field label={t("parts.number")} value={partNo} onChangeText={setPartNo} maxLength={40} autoCapitalize="characters" />
          <Button title={t("common.save")} onPress={add} busy={busy} />
          <Button variant="link" title={t("common.cancel")} onPress={close} />
        </>
      ) : null}

      {panel.kind === "none" && open && toAsk.length > 0 ? (
        <>
          {a.chassis_no ? <Check label={t("parts.addChassis")} value={withChassis} onChange={setWithChassis} /> : null}
          <Button variant="outline" title={t("parts.ask")} onPress={() => void ask()} busy={busy} />
          <Note>{t("parts.privacy")}</Note>
        </>
      ) : null}

      {panel.kind === "asked" ? (
        <>
          <Note tone="ok">{t("parts.askedWhom")}</Note>
          {sellerField(true, t("parts.sellerName"))}
          <Button title={t("common.save")} onPress={() => saveAsked(panel.partIds, panel.saved)} busy={busy} />
          <Button variant="link" title={panel.saved > 0 ? t("common.close") : t("parts.skip")} onPress={close} />
        </>
      ) : null}

      {panel.kind === "order" ? (
        <>
          <Note tone="ok">{t("parts.orderTitle", { name: panel.part.name })}</Note>
          <Choices
            label={t("parts.expectedWhen")}
            options={[...EXPECTED_PICKS.map((d) => ({ value: `p${d}` as ExpectedPick, label: t(`parts.picks.p${d}`) })), { value: "other" as ExpectedPick, label: t("parts.picks.other") }]}
            value={pick}
            onChange={setPick}
          />
          {pick === "other" ? <BsDatePicker value={otherDate} onChange={setOtherDate} lang={lang} /> : null}
          {sellerField(false, t("parts.whichSeller"))}
          <Choices label={t("parts.quality")} options={PART_QUALITIES.map((q) => ({ value: q, label: t(`parts.qualities.${q}`) }))} value={quality} onChange={setQuality} />
          <Button title={t("common.save")} onPress={() => saveOrder(panel.part)} busy={busy} />
          <Button variant="link" title={t("common.cancel")} onPress={close} />
        </>
      ) : null}

      {panel.kind === "none" && open && ordered.length > 0 && job.customer ? (
        <Button variant="link" title={t("parts.tellCustomer")} onPress={() => void tellCustomer()} />
      ) : null}
      {error ? <Note tone="danger">{error}</Note> : null}
    </Card>
  );
}

/** One part: the line, and its buttons right under it when tapped. */
function PartRow({ title, subtitle, status, onPress, children }: { title: string; subtitle: string; status: string; onPress?: () => void; children?: ReactNode }) {
  return (
    <>
      <LineRow title={title} subtitle={subtitle} amount={status} onPress={onPress} />
      {children}
    </>
  );
}
