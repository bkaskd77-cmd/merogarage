import {
  EXPECTED_PICKS,
  expectedOnFor,
  formatNpr,
  isOpenPart,
  MAX_PARTS_PER_ASK,
  PART_QUALITIES,
  partIsLate,
  partOrderSchema,
  partsAskMessage,
  partSellerSchema,
  toNepaliDigits,
  type AskTemplates,
  type JobStatus,
  type PartQuality,
  type PartSource,
  type VehicleAttributes,
} from "@garage/core";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, Share, StyleSheet, Text, View } from "react-native";
import { errorKey } from "../lib/errors";
import { bsDate, nationalPhone, uiLang } from "../lib/format";
import { garagePhone, listJobParts, listSellers, recordAsks, saveSeller, updatePart, type JobPart, type PartSeller } from "../lib/parts";
import { jobPartCosts } from "../lib/purchases";
import { BsDatePicker } from "../ui/BsDatePicker";
import { Button, Check, Choices, Field, Note, Pill, Screen, type PillTone } from "../ui/kit";
import { colors, fonts, lh, radius } from "../ui/theme";

/**
 * Parts desk, Part A, inside "Work and parts" (owner, 8 Dec 2026): a part line can be marked "Need to get". Its getting
 * status (asked, ordered, arrived) shows right under the line with its next buttons. The garage asks sellers from its
 * own phone (the app only writes the message), then records whom it asked and the order. Changes need internet.
 */

type LineInfo = { description: string; qty: number; part_number?: string | null };
type PartsJob = { id: string; org_id: string; status: JobStatus; asset: { attributes: Partial<VehicleAttributes> } | null; customer: { name: string } | null };

/** The job's parts and the garage's sellers; with costs (owner, manager, cashier) also what was paid per part.
 *  Parts are extra: if they fail to load, the job page still shows. */
export function useJobParts(jobId: string | undefined, orgId: string | undefined, jobStatus: JobStatus | undefined, withCosts = false) {
  const [parts, setParts] = useState<JobPart[]>([]);
  const [sellers, setSellers] = useState<PartSeller[]>([]);
  const [costs, setCosts] = useState<Record<string, number>>({});
  const reloadSellers = useCallback(async () => {
    if (orgId) setSellers(await listSellers(orgId).catch(() => []));
  }, [orgId]);
  const reload = useCallback(async () => {
    if (!jobId) return;
    const rows = await listJobParts(jobId).catch(() => null);
    if (!rows) return;
    setParts(rows);
    if (withCosts && rows.some((p) => p.status === "ordered" || p.status === "arrived")) {
      const c = await jobPartCosts(jobId).catch(() => null);
      if (c) setCosts(c);
    }
    if (rows.some((p) => p.seller_id || p.asks.length > 0)) await reloadSellers();
  }, [jobId, withCosts, reloadSellers]);
  // Also when the job moves: closing it turns parts not yet ordered into "not needed".
  useEffect(() => {
    void reload();
  }, [reload, jobStatus]);

  const byLine = useMemo(() => new Map(parts.filter((p) => p.line_id && p.status !== "not_needed").map((p) => [p.line_id!, p])), [parts]);
  /** Parts without a line: still coming (their line was deleted after ordering, or they are older), or arrived and
   *  not yet on the bill. They stay visible until billed or "not needed", so the garage never loses the money. */
  const unlinked = useMemo(() => parts.filter((p) => !p.line_id && (isOpenPart(p.status) || p.status === "arrived")), [parts]);
  return { parts, sellers, costs, byLine, unlinked, reload, reloadSellers };
}

export const sellerName = (sellers: PartSeller[], id: string | null) => (id ? sellers.find((s) => s.id === id)?.name : undefined);

/** What the seller promised, as the line's part source. */
export const QUALITY_SOURCE: Record<PartQuality, PartSource> = { genuine: "genuine_dealer", local: "local_seller", used: "used" };
/** The other way round: what the bill line says about the part, as the seller's promise. */
function qualityOf(source: PartSource | null | undefined): PartQuality | undefined {
  return (Object.keys(QUALITY_SOURCE) as PartQuality[]).find((q) => QUALITY_SOURCE[q] === source);
}

/** Under a part line: where getting it stands, and the next step as buttons. */
export function PartStatus({
  part,
  sellers,
  jobOpen,
  unlinked,
  busy,
  onOrder,
  onArrived,
  onNotNeeded,
  onBill,
  cost,
  onCost,
  loss,
}: {
  part: JobPart;
  sellers: PartSeller[];
  jobOpen: boolean;
  unlinked?: boolean;
  busy?: boolean;
  onOrder: () => void;
  onArrived: () => void;
  onNotNeeded: () => void;
  onBill: () => void;
  /** What was paid for it (owner, manager, cashier): a number, null when not recorded yet, undefined for others. */
  cost?: number | null;
  onCost?: () => void;
  /** How much the bill price is below the cost (paisa), when it is. */
  loss?: number;
}) {
  const { t, i18n } = useTranslation();
  const lang = uiLang(i18n.language);
  if (part.status === "not_needed") return null;
  const late = partIsLate(part);
  const before = part.status === "to_get" || part.status === "asked";
  const tone: PillTone = late ? "danger" : part.status === "to_get" ? "warn" : part.status === "arrived" ? "ok" : "info";
  const label = late ? `⚠ ${t("parts.late")}` : part.status === "arrived" ? `✓ ${t("parts.statuses.arrived")}` : t(`parts.statuses.${part.status}`);
  const askedNames = [...new Set(part.asks.map((a) => sellerName(sellers, a.seller_id)).filter(Boolean))].join(", ");
  const from = sellerName(sellers, part.seller_id);
  const detail = [
    part.status === "asked" && askedNames ? t("parts.askedWho", { names: askedNames }) : "",
    part.status === "ordered" && part.expected_on ? t("parts.expected", { date: bsDate(part.expected_on, lang) }) : "",
    (part.status === "ordered" || part.status === "arrived") && from ? t("parts.from", { seller: from }) : "",
    part.quality ? t(`parts.qualities.${part.quality}`) : "",
    typeof cost === "number" ? t("purchase.costShown", { amount: formatNpr(cost, lang) }) : "",
    unlinked ? t("parts.notOnBill") : "",
  ]
    .filter(Boolean)
    .join(" · ");

  const buttons: { label: string; onPress: () => void }[] = [];
  if (before && jobOpen && !unlinked) buttons.push({ label: t("parts.order"), onPress: onOrder });
  if (before) buttons.push({ label: t("parts.gotIt"), onPress: onArrived });
  if (part.status === "ordered") buttons.push({ label: t("parts.arrived"), onPress: onArrived });
  if (part.status === "ordered" && jobOpen && !unlinked) buttons.push({ label: t("common.edit"), onPress: onOrder });
  else if (isOpenPart(part.status) && (unlinked || !jobOpen)) buttons.push({ label: t("parts.notNeeded"), onPress: onNotNeeded });
  if (part.status === "arrived" && unlinked && jobOpen) buttons.push({ label: t("parts.billYes"), onPress: onBill });
  if (part.status === "arrived" && cost === null && onCost) buttons.push({ label: t("purchase.addCost"), onPress: onCost });

  return (
    <View style={s.wrap}>
      <View style={s.info}>
        <Pill label={label} tone={tone} />
        {detail ? <Text style={s.detail}>{detail}</Text> : null}
        {loss ? <Text style={s.loss}>{`⚠ ${t("purchase.loss", { amount: formatNpr(loss, lang) })}`}</Text> : null}
      </View>
      {buttons.map((b) => (
        <Pressable
          key={b.label}
          onPress={b.onPress}
          disabled={busy}
          accessibilityRole="button"
          style={({ pressed }) => [s.btn, (pressed || busy) && s.pressed]}
        >
          <Text style={s.btnText}>{b.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

/** Below the lines: ask sellers about every part still to get, and tell the customer when ordered parts come. */
export function PartsFooter({
  job,
  parts,
  lineOf,
  garageName,
  onAsked,
}: {
  job: PartsJob;
  parts: JobPart[];
  lineOf: (p: JobPart) => LineInfo | undefined;
  garageName: string;
  onAsked: (partIds: string[]) => void;
}) {
  const { t, i18n } = useTranslation();
  const lang = uiLang(i18n.language);
  const [withChassis, setWithChassis] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const a = job.asset?.attributes ?? {};
  const name = (p: JobPart) => lineOf(p)?.description ?? p.name;
  const toAsk = parts.filter((p) => p.status === "to_get" || p.status === "asked").slice(0, MAX_PARTS_PER_ASK);
  const ordered = parts.filter((p) => p.status === "ordered");
  const vehicleName = [a.make, a.model].filter(Boolean).join(" ") || (a.kind && a.kind !== "other" ? t(`vehicle.kinds.${a.kind}`) : t("parts.aVehicle"));
  if (toAsk.length === 0 && (ordered.length === 0 || !job.customer)) return null;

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
          parts: toAsk.map((p) => {
            const l = lineOf(p);
            return { name: name(p), qty: l?.qty ?? p.qty, part_number: l?.part_number ?? p.part_number };
          }),
          includeChassis: withChassis,
        },
        T,
      );
      await Share.share({ message });
      onAsked(toAsk.map((p) => p.id));
    });

  const tellCustomer = () =>
    run(async () => {
      const latest = ordered.map((p) => p.expected_on ?? "").sort().at(-1) ?? "";
      const message = t("parts.customerMessage", {
        name: job.customer?.name.split(" ")[0] ?? "",
        vehicle: vehicleName,
        parts: ordered.map(name).join(", "),
        date: latest ? bsDate(latest, lang) : "",
        garage: garageName,
      });
      await Share.share({ message });
    });

  return (
    <>
      {toAsk.length > 0 ? (
        <>
          {a.chassis_no ? <Check label={t("parts.addChassis")} value={withChassis} onChange={setWithChassis} /> : null}
          <Button variant="outline" title={t("parts.askCount", { n: lang === "ne" ? toNepaliDigits(String(toAsk.length)) : toAsk.length })} onPress={() => void ask()} busy={busy} />
          <Note>{t("parts.privacy")}</Note>
        </>
      ) : null}
      {ordered.length > 0 && job.customer ? <Button variant="link" title={t("parts.tellCustomer")} onPress={() => void tellCustomer()} /> : null}
      {error ? <Note tone="danger">{error}</Note> : null}
    </>
  );
}

/** Seller name with the garage's own sellers as chips; the phone only when the seller has none yet. */
export function SellerPicker({
  label,
  sellers,
  name,
  onName,
  phone,
  onPhone,
}: {
  label: string;
  sellers: PartSeller[];
  name: string;
  onName: (v: string) => void;
  phone?: string;
  onPhone?: (v: string) => void;
}) {
  const { t } = useTranslation();
  const q = name.trim().toLowerCase();
  const match = sellers.find((x) => x.name.toLowerCase() === q);
  const chips = sellers.filter((x) => !q || x.name.toLowerCase().includes(q)).slice(0, 8);
  return (
    <>
      <Field label={label} value={name} onChangeText={onName} maxLength={80} />
      {chips.length > 0 ? (
        <Choices
          label={t("parts.sellerBook")}
          options={chips.map((x) => ({ value: x.id, label: x.name }))}
          value={match?.id}
          onChange={(id) => onName(sellers.find((x) => x.id === id)?.name ?? "")}
        />
      ) : null}
      {onPhone && !match?.phone ? (
        <Field label={t("parts.sellerPhone")} value={phone ?? ""} onChangeText={onPhone} keyboardType="phone-pad" maxLength={14} />
      ) : null}
    </>
  );
}

/** After sharing the ask: whom did you send it to? */
export function PartAskedForm({ orgId, partIds, sellers, onDone }: { orgId: string; partIds: string[]; sellers: PartSeller[]; onDone: () => void }) {
  const { t } = useTranslation();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    const parsed = partSellerSchema.safeParse({ name, phone });
    if (!parsed.success) return setError(t(`errors.${parsed.error.issues[0]?.message ?? "generic"}`));
    setBusy(true);
    setError(null);
    try {
      await recordAsks(partIds, await saveSeller(orgId, parsed.data));
      onDone();
    } catch (e) {
      setError(t(errorKey(e)));
      setBusy(false);
    }
  };

  return (
    <Screen title={t("parts.askedWhom")} onBack={onDone}>
      <SellerPicker label={t("parts.sellerName")} sellers={sellers} name={name} onName={setName} phone={phone} onPhone={setPhone} />
      {error ? <Note tone="danger">{error}</Note> : null}
      <Button title={t("common.save")} onPress={() => void save()} busy={busy} />
      <Button variant="link" title={t("parts.skip")} onPress={onDone} />
    </Screen>
  );
}

type ExpectedPick = "p0" | "p1" | "p3" | "p7" | "other";

/** Ordered: when it comes (needed for "late"), and optionally from whom and what the seller promised. */
export function PartOrderForm({
  orgId,
  part,
  name,
  sellers,
  approved,
  lineSeller,
  lineSource,
  onDone,
  onSaved,
}: {
  orgId: string;
  part: JobPart;
  name: string;
  /** Shop and source already written on the bill line: the order starts with them. */
  lineSeller?: string | null;
  lineSource?: PartSource | null;
  /** The customer approved the current estimate (on the link, or in person). */
  approved: boolean;
  sellers: PartSeller[];
  onDone: () => void;
  onSaved: (firstOrder: boolean) => void;
}) {
  const { t, i18n } = useTranslation();
  const lang = uiLang(i18n.language);
  const askedOnce = part.asks.length === 1 ? sellerName(sellers, part.asks[0]!.seller_id) : undefined;
  const [pick, setPick] = useState<ExpectedPick>(part.expected_on ? "other" : "p1");
  const [otherDate, setOtherDate] = useState<string | null>(part.expected_on);
  const [seller, setSeller] = useState(sellerName(sellers, part.seller_id) ?? askedOnce ?? lineSeller ?? "");
  const [quality, setQuality] = useState<PartQuality | undefined>(part.quality ?? qualityOf(lineSource));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    const expectedOn = pick === "other" ? otherDate : expectedOnFor(Number(pick.slice(1)));
    const order = partOrderSchema.safeParse({ expectedOn, quality });
    if (!order.success) return setError(t("errors.expected_invalid"));
    const sel = seller.trim() ? partSellerSchema.safeParse({ name: seller }) : null;
    if (sel && !sel.success) return setError(t(`errors.${sel.error.issues[0]?.message ?? "generic"}`));
    setBusy(true);
    setError(null);
    try {
      const sellerId = sel?.success ? await saveSeller(orgId, sel.data) : null;
      await updatePart(part.id, { status: "ordered", expected_on: order.data.expectedOn, seller_id: sellerId, quality: order.data.quality ?? null });
      onSaved(part.status !== "ordered");
    } catch (e) {
      setError(t(errorKey(e)));
      setBusy(false);
    }
  };

  return (
    <Screen title={t("parts.orderTitle", { name })} onBack={onDone}>
      {approved ? null : <Note tone="warn">{t("parts.notApproved")}</Note>}
      <Choices
        label={t("parts.expectedWhen")}
        options={[...EXPECTED_PICKS.map((d) => ({ value: `p${d}` as ExpectedPick, label: t(`parts.picks.p${d}`) })), { value: "other" as ExpectedPick, label: t("parts.picks.other") }]}
        value={pick}
        onChange={setPick}
      />
      {pick === "other" ? <BsDatePicker value={otherDate} onChange={setOtherDate} lang={lang} /> : null}
      <SellerPicker label={t("parts.whichSeller")} sellers={sellers} name={seller} onName={setSeller} />
      <Choices label={t("parts.quality")} options={PART_QUALITIES.map((q) => ({ value: q, label: t(`parts.qualities.${q}`) }))} value={quality} onChange={setQuality} />
      {error ? <Note tone="danger">{error}</Note> : null}
      <Button title={t("common.save")} onPress={() => void save()} busy={busy} />
      <Button variant="link" title={t("common.cancel")} onPress={onDone} />
    </Screen>
  );
}

const s = StyleSheet.create({
  wrap: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: -4, marginBottom: 4 },
  info: { flex: 1, gap: 4, alignItems: "flex-start" },
  detail: { fontFamily: fonts.regular, fontSize: 14, lineHeight: lh(14), color: colors.muted },
  loss: { fontFamily: fonts.semibold, fontSize: 14, lineHeight: lh(14), color: colors.danger },
  btn: { borderWidth: 1.5, borderColor: colors.primary, borderRadius: radius.button, paddingHorizontal: 12, minHeight: 40, justifyContent: "center" },
  btnText: { fontFamily: fonts.semibold, fontSize: 15, color: colors.primary },
  pressed: { opacity: 0.6 },
});
