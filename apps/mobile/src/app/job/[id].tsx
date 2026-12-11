import {
  can,
  canMoveJob,
  canSeeCosts,
  COMPLAINT_CHIPS,
  confirmationCovers,
  formatNpr,
  hasDriveBattery,
  isOpenStatus,
  JOB_STATUSES,
  jobLineSchema,
  LINE_KINDS,
  nextStatus,
  PART_QTY_MAX,
  PART_SOURCES,
  payByPassed,
  rupeesToPaisa,
  sourceHasSeller,
  toNepaliDigits,
  type JobStatus,
  type LineKind,
  type PartSource,
} from "@garage/core";
import { useLocalSearchParams } from "expo-router";
import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, Alert, BackHandler, Linking, Platform, Share } from "react-native";
import { issueEstimate } from "../../lib/documents";
import { estimateLink, linkPageReady } from "../../lib/config";
import { errorKey } from "../../lib/errors";
import { useOnlineAgain } from "../../lib/net";
import { useQueue } from "../../lib/queue";
import { bsDate, eveningIso, nationalPhone, plateText, relTime, uiLang, vehicleLine } from "../../lib/format";
import {
  addLineAnywhere,
  approvalState,
  approveInPerson,
  callPending,
  deleteLine,
  getJob,
  getJobEvents,
  getJobLines,
  hasActiveLink,
  listStaff,
  shareJobLink,
  stopSharing,
  suggestLines,
  moveStatus,
  updateJob,
  updateLine,
  type Job,
  type ShownJob,
  type ShownLine,
  type JobEvent,
  type JobLine,
  type Staff,
  type Suggestion,
} from "../../lib/jobs";
import { jobConfirmations, type JobConfirmations } from "../../lib/payments";
import { addPart, listSellers, updatePart, type JobPart, type PartSeller } from "../../lib/parts";
import { JobBattery } from "../../screens/JobBattery";
import { JobDocuments } from "../../screens/JobDocuments";
import { PartAskedForm, PartOrderForm, PartStatus, PartsFooter, QUALITY_SOURCE, sellerName, useJobParts } from "../../screens/JobParts";
import { DeliverForm } from "../../screens/DeliverForm";
import { JobPayments } from "../../screens/JobPayments";
import { PaymentClaimCard } from "../../screens/PaymentClaimCard";
import { PurchaseForm } from "../../screens/PurchaseForm";
import { JobPhotos } from "../../screens/JobPhotos";
import { useGarage } from "../../state/session";
import { Body, Button, Card, CardHeader, Check, Choices, Field, IconButton, Item, LineRow, Note, Pill, Row, Screen, Stepper, type StepState } from "../../ui/kit";

type Mode =
  | { kind: "view" }
  | { kind: "line"; line: JobLine | null; fromPart?: { part: JobPart; seller?: string }; back?: "deliver" }
  | { kind: "details" }
  | { kind: "discount" }
  | { kind: "partOrder"; part: JobPart }
  | { kind: "partAsked"; partIds: string[] }
  | { kind: "partCost"; part: JobPart; arrival: boolean }
  | { kind: "deliver" };

export default function JobCard() {
  const { t, i18n } = useTranslation();
  const lang = uiLang(i18n.language);
  const { id } = useLocalSearchParams<{ id: string }>();
  const garage = useGarage();
  const [job, setJob] = useState<ShownJob | null | undefined>(undefined);
  const [lines, setLines] = useState<ShownLine[]>([]);
  const [events, setEvents] = useState<JobEvent[]>([]);
  const [staff, setStaff] = useState<Staff[]>([]);
  const [mode, setMode] = useState<Mode>({ kind: "view" });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [linkOpen, setLinkOpen] = useState(false);
  const [showStatus, setShowStatus] = useState(false);
  const [docsKey, setDocsKey] = useState(0);
  const [confirms, setConfirms] = useState<JobConfirmations | null>(null);
  // Delivered on udharo: once the receipt exists, offer to send it (the customer confirms the balance and a pay-by date).
  const [offerReceipt, setOfferReceipt] = useState(false);
  const shareRef = useRef<() => void>(() => undefined);
  const costs = !!garage && canSeeCosts(garage.role);
  const jp = useJobParts(id, garage?.orgId, job?.status, costs);

  const reload = useCallback(async () => {
    try {
      const [j, l, e, link, c] = await Promise.all([
        getJob(id),
        getJobLines(id),
        getJobEvents(id).catch(() => []),
        hasActiveLink(id).catch(() => false),
        jobConfirmations(id).catch(() => null), // extra: an older database or no network just hides it
      ]);
      setJob(j);
      setLines(l);
      setEvents(e);
      setLinkOpen(link);
      setConfirms(c);
    } catch (err) {
      setError(t(errorKey(err)));
      setJob((cur) => cur ?? null);
    }
  }, [id, t]);
  const queue = useQueue();
  const online = useOnlineAgain();
  // Reload when offline changes are made or sent (queue.version changes).
  useEffect(() => {
    void reload();
  }, [reload, queue.version, online]);
  // The phone's back button closes a form and returns to the job (or to the delivery screen it came from).
  useEffect(() => {
    if (mode.kind === "view" || mode.kind === "deliver" || Platform.OS === "web") return; // the delivery screen handles it itself; web has no back button
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      setMode(mode.kind === "line" && mode.back === "deliver" ? { kind: "deliver" } : { kind: "view" });
      return true;
    });
    return () => sub.remove();
  }, [mode]);
  useEffect(() => {
    if (!offerReceipt || job?.status !== "delivered" || job.receipt_no == null) return;
    setOfferReceipt(false);
    Alert.alert(t("deliver.sendReceipt"), t("deliver.sendReceiptNote"), [
      { text: t("parts.skip"), style: "cancel" },
      { text: t("deliver.send"), onPress: () => shareRef.current() },
    ]);
  }, [offerReceipt, job, t]);
  useEffect(() => {
    if (garage) listStaff(garage.orgId).then(setStaff).catch(() => setStaff([]));
  }, [garage]);

  if (job === undefined) return <ActivityIndicator style={{ flex: 1 }} size="large" />;
  if (job === null || !garage) {
    return (
      <Screen title={t("job.newTitle")}>
        <Note tone="danger">{error ?? t("errors.notFound")}</Note>
      </Screen>
    );
  }

  const done = async () => {
    setMode({ kind: "view" });
    await reload();
  };
  const billPart = (p: JobPart) => setMode({ kind: "line", line: null, fromPart: { part: p, seller: sellerName(jp.sellers, p.seller_id) } });
  /** When a part arrives, make sure it gets charged: no line yet → add it to the bill; line still at Rs 0 → add the price. */
  const billCheck = (p: JobPart, cost?: number) => {
    if (!isOpenStatus(job.status)) return;
    const line = lines.find((l) => l.id === p.line_id);
    if (!p.line_id) {
      Alert.alert(t("parts.billAsk", { name: p.name }), "", [
        { text: t("parts.skip"), style: "cancel" },
        { text: t("parts.billYes"), onPress: () => billPart(p) },
      ]);
    } else if (line && !line.pending && line.unit_price_paisa === 0 && line.part_source !== "customer_brought") {
      Alert.alert(t("parts.priceAsk", { name: line.description }), "", [
        { text: t("parts.skip"), style: "cancel" },
        { text: t("parts.priceYes"), onPress: () => setMode({ kind: "line", line }) },
      ]);
    } else if (line && !line.pending && cost && line.line_total_paisa < cost && line.part_source !== "customer_brought") {
      Alert.alert(
        t("purchase.lossAsk", { price: formatNpr(line.line_total_paisa, lang), cost: formatNpr(cost, lang) }),
        t("purchase.loss", { amount: formatNpr(cost - line.line_total_paisa, lang) }),
        [
          { text: t("parts.skip"), style: "cancel" },
          { text: t("parts.priceYes"), onPress: () => setMode({ kind: "line", line }) },
        ],
      );
    }
  };
  if (mode.kind === "line") {
    const part = mode.line ? jp.parts.find((p) => p.line_id === mode.line!.id) : undefined;
    const back = mode.back;
    const lineDone = async () => {
      await done();
      await jp.reload();
      if (back === "deliver") setMode({ kind: "deliver" });
    };
    const linked = part ?? mode.fromPart?.part;
    return (
      <LineForm
        job={job}
        line={mode.line}
        part={part}
        fromPart={mode.fromPart}
        position={lines.length}
        cost={linked && costs ? jp.costs[linked.id] : undefined}
        partSeller={part && (part.status === "ordered" || part.status === "arrived") ? sellerName(jp.sellers, part.seller_id) : undefined}
        onDone={lineDone}
      />
    );
  }
  if (mode.kind === "partAsked") {
    const askedDone = async () => {
      setMode({ kind: "view" });
      await jp.reload();
    };
    return <PartAskedForm orgId={job.org_id} partIds={mode.partIds} sellers={jp.sellers} onDone={() => void askedDone()} />;
  }
  if (mode.kind === "partOrder") {
    const part = mode.part;
    const ordered = async (firstOrder: boolean) => {
      setMode({ kind: "view" });
      await Promise.all([jp.reload(), reload()]);
      if (!firstOrder || (job.status !== "received" && job.status !== "working") || !canMoveJob(job.status, "waiting_parts", garage.role)) return;
      Alert.alert(t("parts.setWaiting"), "", [
        { text: t("common.cancel"), style: "cancel" },
        {
          text: t("parts.setWaitingYes"),
          onPress: () =>
            void moveStatus(job, "waiting_parts")
              .then(reload)
              .catch((e) => setError(t(errorKey(e)))),
        },
      ]);
    };
    const partLine = lines.find((l) => l.id === part.line_id);
    return (
      <PartOrderForm
        orgId={job.org_id}
        part={part}
        name={partLine?.description ?? part.name}
        approved={approvalState(job) === "approved"}
        lineSeller={partLine?.seller_name}
        lineSource={partLine?.part_source}
        sellers={jp.sellers}
        onDone={() => setMode({ kind: "view" })}
        onSaved={(first) => void ordered(first)}
      />
    );
  }
  if (mode.kind === "partCost") {
    const { part, arrival } = mode;
    const line = lines.find((l) => l.id === part.line_id);
    const costDone = async (saved: boolean, cost?: number) => {
      setMode({ kind: "view" });
      await jp.reload();
      if (arrival || saved) billCheck(part, cost);
    };
    return (
      <PurchaseForm
        orgId={job.org_id}
        title={t("purchase.title", { name: line?.description ?? part.name })}
        sellers={jp.sellers}
        part={part}
        description={line?.description ?? part.name}
        qty={line?.qty ?? part.qty}
        later={arrival}
        onDone={(saved, cost) => void costDone(saved, cost)}
      />
    );
  }
  if (mode.kind === "deliver") {
    return (
      <DeliverForm
        job={job}
        role={garage.role}
        title={t("deliver.title", { plate: job.asset ? plateText(job.asset.identifier_key, lang) : `#${job.number}` })}
        fuel={job.asset?.attributes.fuel}
        lines={lines}
        parts={jp.parts}
        onCancel={() => setMode({ kind: "view" })}
        onDelivered={(onUdharo) => {
          if (onUdharo) setOfferReceipt(true);
          void done();
        }}
        onBillPart={(p) => setMode({ kind: "line", line: null, fromPart: { part: p, seller: sellerName(jp.sellers, p.seller_id) }, back: "deliver" })}
        onPrice={(id) => {
          const line = lines.find((l) => l.id === id);
          if (line) setMode({ kind: "line", line, back: "deliver" });
        }}
        onBattery={() => setMode({ kind: "view" })}
      />
    );
  }
  if (mode.kind === "details") return <DetailsForm job={job} staff={staff} onDone={done} />;
  if (mode.kind === "discount") return <DiscountForm job={job} onDone={done} />;

  const open = isOpenStatus(job.status);
  const role = garage.role;
  const isBoss = can(role, "customer.archive"); // owner/manager
  const approval = approvalState(job);
  const next = nextStatus(job.status);
  const mechanicName = (uid: string | null) => {
    const s = staff.find((x) => x.user_id === uid);
    return s ? s.display_name || t(`roles.${s.role}`) : null;
  };

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      await reload();
    } catch (e) {
      setError(t(errorKey(e)));
    } finally {
      setBusy(false);
    }
  };
  const fuel = job.asset?.attributes.fuel;
  /** History: how it was delivered (the money at that moment; older events have none → plain "Delivered"). */
  const statusEvent = (e: JobEvent) => {
    const d = e.status === "delivered" ? e.detail : null;
    if (!d || !d.total_paisa || d.balance_paisa == null) return t(`job.statuses.${e.status}`);
    return d.balance_paisa > 0 ? t("job.deliveredUdharo", { amount: formatNpr(d.balance_paisa, lang) }) : t("job.deliveredPaid");
  };
  const moveNow = (to: JobStatus) => run(() => moveStatus(job, to));
  /** Delivered opens the delivery screen: what is missing (never blocks), then paid now or udharo (owner, 9 Dec 2026). */
  const move = async (to: JobStatus) => {
    if (to !== "delivered") return moveNow(to);
    setMode({ kind: "deliver" });
  };
  const waiting = !!job.pending && job.number === 0; // made offline, not on the server yet
  const isReceipt = job.status === "delivered" && job.receipt_no != null;
  const owes = isReceipt && job.balance_paisa > 0;
  // The customer's confirmation counts for the current receipt while the balance is at most the confirmed amount.
  const confirmation = owes && confirms ? (confirms.rows.find((c) => confirmationCovers(c, job.balance_paisa, confirms.receipt_doc_id)) ?? null) : null;
  const share = () =>
    run(async () => {
      // Sharing an estimate locks it with a number (owner decision 6 Dec 2026); the link works even if that fails.
      if (!isReceipt && open && lines.length > 0) {
        await issueEstimate(job.id).catch(() => null);
        setDocsKey((k) => k + 1);
      }
      const token = await shareJobLink(job.id);
      const message = t(isReceipt ? (owes && !confirmation ? "job.receiptConfirmMessage" : "job.receiptMessage") : "job.shareMessage", {
        name: job.customer?.name.split(" ")[0] ?? "",
        garage: garage.orgName,
        plate: job.asset ? plateText(job.asset.identifier_key, lang) : "",
        amount: formatNpr(job.balance_paisa, lang),
        url: estimateLink(token),
      });
      await Share.share({ message });
    });
  shareRef.current = () => void share();
  const stop = () =>
    Alert.alert(t("job.stopSharing"), t("job.stopConfirm"), [
      { text: t("common.cancel"), style: "cancel" },
      { text: t("common.yes"), style: "destructive", onPress: () => void run(() => stopSharing(job.id)) },
    ]);
  const cancel = () =>
    Alert.alert(t("job.cancelJob"), t("job.cancelConfirm"), [
      { text: t("common.cancel"), style: "cancel" },
      { text: t("common.yes"), style: "destructive", onPress: () => void moveNow("cancelled") },
    ]);

  const statusOptions = JOB_STATUSES.filter((s) => s !== "cancelled" && (s === job.status || canMoveJob(job.status, s, role))).map((s) => ({
    value: s,
    label: t(`job.statuses.${s}`),
  }));

  const num = (n: number) => (lang === "ne" ? toNepaliDigits(String(n)) : String(n));
  const stage = STAGE[job.status];
  const steps = STEPS.map((st, i) => ({
    label: t(`job.statuses.${st}`),
    state: (i < stage || (i === stage && job.status === "delivered") ? "done" : i === stage ? "current" : "todo") as StepState,
  }));
  const jobNo = job.number > 0 ? `#${num(job.number)}` : t("job.newNo");
  const headerSub = [jobNo, job.asset ? vehicleLine(job.asset.attributes, t) : "", job.customer?.name ?? ""].filter(Boolean).join(" · ");
  const approvalTone = approval === "approved" ? "ok" : approval === "changed" ? "danger" : "warn";
  /** A part arrived: owner, manager and cashier first note what it cost (or "Later"), then the bill check. */
  const costFor = (p: JobPart) => (costs ? (jp.costs[p.id] ?? null) : undefined);
  /** Bill price below what was paid (only for those who see costs). */
  const lossFor = (p: JobPart) => {
    const cost = costs ? jp.costs[p.id] : undefined;
    const line = lines.find((l) => l.id === p.line_id);
    if (!cost || !line || line.part_source === "customer_brought" || line.line_total_paisa >= cost) return undefined;
    return cost - line.line_total_paisa;
  };
  const partStep = (p: JobPart, status: "arrived" | "not_needed") =>
    run(async () => {
      await updatePart(p.id, { status });
      await jp.reload();
      if (status !== "arrived") return;
      if (costFor(p) === null) {
        await jp.reloadSellers();
        return setMode({ kind: "partCost", part: { ...p, status: "arrived" }, arrival: true });
      }
      billCheck(p);
    });
  const partStatus = (p: JobPart, unlinked = false) => (
    <PartStatus
      part={p}
      sellers={jp.sellers}
      jobOpen={open}
      unlinked={unlinked}
      busy={busy}
      onOrder={() => {
        void jp.reloadSellers();
        setMode({ kind: "partOrder", part: p });
      }}
      onArrived={() => void partStep(p, "arrived")}
      onNotNeeded={() => void partStep(p, "not_needed")}
      onBill={() => billPart(p)}
      cost={costFor(p)}
      loss={lossFor(p)}
      onCost={() => {
        void jp.reloadSellers();
        setMode({ kind: "partCost", part: p, arrival: false });
      }}
    />
  );

  return (
    <Screen
      title={job.asset ? plateText(job.asset.identifier_key, lang) : jobNo}
      subtitle={headerSub}
      right={job.customer ? <IconButton icon="phone" label={`${t("customer.call")} ${nationalPhone(job.customer.phone)}`} onPress={() => void Linking.openURL(`tel:${job.customer!.phone}`)} /> : undefined}
    >
      {error ? <Note tone="danger">{error}</Note> : null}
      {job.pending ? <Note tone="warn">{t(waiting ? "sync.jobWaiting" : "sync.changesWaiting")}</Note> : null}

      <Card>
        {job.status === "cancelled" ? <Note tone="danger">{`${t("job.statuses.cancelled")} · ${t("job.closed")}`}</Note> : <Stepper steps={steps} />}
        {job.status === "waiting_parts" ? <Pill label={t("job.statuses.waiting_parts")} tone="warn" /> : null}
        {open && next ? <Button title={t("job.moveTo", { status: t(`job.statuses.${next}`) })} onPress={() => void move(next)} busy={busy} /> : null}
        {open && showStatus ? (
          <Choices label={t("job.status")} options={statusOptions} value={job.status} onChange={(st) => st !== job.status && void move(st)} />
        ) : open ? (
          <Button variant="link" title={t("job.changeStatus")} onPress={() => setShowStatus(true)} />
        ) : null}
        {!open && canMoveJob(job.status, "ready", role) ? <Button variant="link" title={t("job.reopen")} onPress={() => void move("ready")} /> : null}
      </Card>

      <Card>
        <CardHeader title={t("job.details")} action={open && !waiting ? { label: t("common.edit"), onPress: () => setMode({ kind: "details" }) } : undefined} />
        <Body>{job.complaint}</Body>
        {job.promised_at && open ? <Note>{t("job.promisedAt", { when: relTime(job.promised_at, t, lang) })}</Note> : null}
        {job.odometer_km != null ? <Row label={t("job.odometer")} value={t("vehicle.km", { n: num(job.odometer_km) })} /> : null}
        {job.assigned_to && mechanicName(job.assigned_to) ? <Note>{t("job.assigned", { name: mechanicName(job.assigned_to) })}</Note> : null}
        {job.notes ? <Note>{job.notes}</Note> : null}
      </Card>

      <Card>
        <CardHeader title={t("job.lines")} action={open ? { label: t("job.addShort"), onPress: () => setMode({ kind: "line", line: null }) } : undefined} />
        {lines.length === 0 ? <Note>{t("job.noLines")}</Note> : null}
        {lines.map((l) => (
          <Fragment key={l.id}>
          <LineRow
            title={l.description}
            subtitle={[
              t(`job.kinds.${l.kind}`),
              l.part_source ? t(`job.sources.${l.part_source}`) : "",
              `${lang === "ne" ? toNepaliDigits(String(l.qty)) : l.qty} × ${formatNpr(l.unit_price_paisa, lang)}`,
            ]
              .filter(Boolean)
              .join(" · ")}
            amount={formatNpr(l.line_total_paisa, lang)}
            onPress={open && !l.pending ? () => setMode({ kind: "line", line: l }) : undefined}
          />
          {!waiting && jp.byLine.get(l.id) ? partStatus(jp.byLine.get(l.id)!) : null}
          </Fragment>
        ))}
        {waiting
          ? null
          : jp.unlinked.map((p) => (
              <Fragment key={p.id}>
                <LineRow title={p.name} amount="" />
                {partStatus(p, true)}
              </Fragment>
            ))}
        {job.discount_paisa > 0 ? (
          <>
            <Row label={t("job.subtotal")} value={formatNpr(job.subtotal_paisa, lang)} />
            <Row label={t("job.discount")} value={`- ${formatNpr(job.discount_paisa, lang)}`} />
          </>
        ) : null}
        <Row label={t("job.total")} value={formatNpr(job.total_paisa, lang)} strong />
        {open && job.subtotal_paisa > 0 && !waiting ? <Button variant="link" title={t("job.discount")} onPress={() => setMode({ kind: "discount" })} /> : null}
        {open && !waiting ? (
          <PartsFooter
            job={job}
            parts={jp.parts}
            lineOf={(p) => lines.find((l) => l.id === p.line_id)}
            garageName={garage.orgName}
            onAsked={(partIds) => {
              void jp.reloadSellers();
              setMode({ kind: "partAsked", partIds });
            }}
          />
        ) : null}
      </Card>

      {waiting ? null : (
        <>
      <PaymentClaimCard key={`${job.id}:${job.balance_paisa}`} job={job} role={role} onDone={() => void reload()} />
      <JobPayments key={`pay:${job.paid_paisa}`} job={job} role={role} onChanged={() => void reload()} />
      <JobDocuments job={job} hasLines={lines.length > 0} canCancel={isBoss} refreshKey={docsKey} />

      <Note tone={approvalTone}>
        {approval === "none"
          ? t("job.approvalNone")
          : approval === "approved"
            ? t("job.approvalApproved", { method: t(`job.methods.${job.approval_method ?? "in_person"}`) })
            : t("job.approvalChanged")}
      </Note>
      {callPending(job) ? <Note tone="danger">{t("job.callRequested", { when: relTime(job.call_requested_at!, t, lang) })}</Note> : null}
      {open && approval !== "approved" && job.total_paisa > 0 ? (
        <Button variant="outline" title={t("job.approveInPerson")} onPress={() => void run(() => approveInPerson(job.id, job.estimate_version))} />
      ) : null}
      {isReceipt && job.delivered_at ? <Note tone="ok">{t("job.receiptNo", { n: num(job.receipt_no!), date: bsDate(job.delivered_at, lang) })}</Note> : null}
      {owes && confirms ? (
        confirmation ? (
          <Note tone={payByPassed(confirmation.pay_by) ? "danger" : "ok"}>
            {[
              t("job.confirmedBy", {
                amount: formatNpr(confirmation.amount_paisa, lang),
                date: bsDate(confirmation.confirmed_at, lang),
                payBy: bsDate(confirmation.pay_by, lang),
              }),
              payByPassed(confirmation.pay_by) ? t("job.payByPassed") : "",
            ]
              .filter(Boolean)
              .join(" · ")}
          </Note>
        ) : (
          <Note tone="warn">{t("job.notConfirmed")}</Note>
        )
      ) : null}
      {linkPageReady ? (
        <Button variant="outline" title={t(isReceipt ? "job.shareReceipt" : "job.share")} onPress={() => void share()} busy={busy} />
      ) : (
        <Note>{t("job.linkNotReady")}</Note>
      )}
      {linkOpen ? (
        <>
          <Note>{t("job.shared")}</Note>
          <Button variant="link" title={t("job.stopSharing")} onPress={stop} />
        </>
      ) : null}

      {hasDriveBattery(fuel) ? <JobBattery job={job} canRemove={isBoss} /> : null}
      <JobPhotos job={job} />
        </>
      )}

      <Card>
        <CardHeader title={t("job.history")} />
        {events.map((e) => (
          <Note key={e.id}>
            {`${relTime(e.at, t, lang)} · ${
              e.kind === "status" && e.status
                ? statusEvent(e)
                : e.kind === "call_request"
                  ? t("job.callEvent")
                  : t("job.approvedEvent", { method: t(`job.methods.${e.detail?.method === "link" ? "link" : "in_person"}`) })
            }`}
          </Note>
        ))}
      </Card>

      {open && isBoss ? <Button variant="link" title={t("job.cancelJob")} onPress={cancel} /> : null}
    </Screen>
  );
}

const STEPS = ["received", "working", "ready", "delivered"] as const;
const STAGE: Record<JobStatus, number> = { received: 0, working: 1, waiting_parts: 1, ready: 2, delivered: 3, cancelled: -1 };

/** Add or edit one line. Typing shows this garage's past items with their last price. */
function LineForm({
  job,
  line,
  part,
  fromPart,
  position,
  cost,
  partSeller,
  onDone,
}: {
  job: Job;
  line: JobLine | null;
  /** The part to get linked to this line, if any. */
  part?: JobPart;
  /** Putting a part without a line on the bill: the new line starts from it and gets linked to it. */
  fromPart?: { part: JobPart; seller?: string };
  position: number;
  /** What the garage paid for this part (owner, manager, cashier only). */
  cost?: number;
  /** The seller from the part's order: the line takes it, nobody types it twice. */
  partSeller?: string;
  onDone: () => void;
}) {
  const { t, i18n } = useTranslation();
  const lang = uiLang(i18n.language);
  const [kind, setKind] = useState<LineKind>(line?.kind ?? "part");
  const [description, setDescription] = useState(line?.description ?? fromPart?.part.name ?? "");
  const [qty, setQty] = useState(line ? String(line.qty) : fromPart ? String(fromPart.part.qty) : "1");
  const [price, setPrice] = useState(line ? String(line.unit_price_paisa / 100) : "");
  const [source, setSource] = useState<PartSource | undefined>(line?.part_source ?? (fromPart?.part.quality ? QUALITY_SOURCE[fromPart.part.quality] : undefined));
  const [seller, setSeller] = useState(partSeller ?? line?.seller_name ?? fromPart?.seller ?? "");
  const [brand, setBrand] = useState(line?.part_brand ?? "");
  const [partNo, setPartNo] = useState(line?.part_number ?? fromPart?.part.part_number ?? "");
  const [more, setMore] = useState(!!(line?.part_brand || line?.part_number || fromPart?.part.part_number));
  // "Need to get": only while the part is not yet ordered (after that its buttons are under the line).
  const partBefore = !fromPart && (!part || part.status === "to_get" || part.status === "asked" || part.status === "not_needed");
  const hadNeed = !!part && part.status !== "not_needed";
  const [needGet, setNeedGet] = useState(hadNeed);
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  // The garage's seller book: shops typed here are suggested from it, and a new shop joins it when the line is saved.
  const [book, setBook] = useState<PartSeller[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (kind !== "part" || partSeller) return;
    let live = true;
    listSellers(job.org_id)
      .then((b) => live && setBook(b))
      .catch(() => live && setBook([]));
    return () => {
      live = false;
    };
  }, [kind, partSeller, job.org_id]);
  const typedSeller = seller.trim().toLowerCase();
  const sellerMatches = typedSeller
    ? book.filter((b) => b.name.toLowerCase().includes(typedSeller) && b.name.toLowerCase() !== typedSeller).slice(0, 4)
    : [];

  useEffect(() => {
    if (line) return; // no suggestions while editing an existing line
    const h = setTimeout(() => {
      suggestLines(job.org_id, description.trim())
        .then((s) => setSuggestions(s.filter((x) => x.description.toLowerCase() !== description.trim().toLowerCase())))
        .catch(() => setSuggestions([]));
    }, 250);
    return () => clearTimeout(h);
  }, [description, job.org_id, line]);

  async function save() {
    const parsed = jobLineSchema.safeParse({
      kind,
      description,
      qty,
      unitPrice: price,
      partSource: source,
      sellerName: seller,
      partBrand: brand,
      partNumber: partNo,
    });
    if (!parsed.success) {
      setError(t(`errors.${parsed.error.issues[0]?.message ?? "generic"}`));
      return;
    }
    setBusy(true);
    try {
      let lineId = line?.id;
      let sent = true;
      if (line) await updateLine(line.id, parsed.data);
      else ({ id: lineId, sent } = await addLineAnywhere(job.id, parsed.data, position));
      if (kind === "part" && partBefore && needGet !== hadNeed && lineId) {
        try {
          if (needGet && !part && !sent) Alert.alert(t("parts.online"));
          else if (needGet && !part) {
            const name = parsed.data.description.slice(0, 80);
            await addPart(job.org_id, job.id, lineId, { name, qty: Math.min(parsed.data.qty, PART_QTY_MAX), partNumber: parsed.data.partNumber, note: undefined });
          } else if (part) await updatePart(part.id, { status: needGet ? "to_get" : "not_needed" });
        } catch (e) {
          // The line is saved; only the "need to get" mark failed.
          Alert.alert(t(errorKey(e)));
        }
      }
      if (!line && fromPart && lineId) {
        // Link the part to its new line, so it no longer shows as "not on the bill yet".
        if (!sent) Alert.alert(t("parts.online"));
        else await updatePart(fromPart.part.id, { line_id: lineId }).catch((e) => Alert.alert(t(errorKey(e))));
      }
      onDone();
    } catch (e) {
      setError(t(errorKey(e)));
      setBusy(false);
    }
  }

  async function remove() {
    if (!line) return;
    setBusy(true);
    try {
      await deleteLine(line.id);
      onDone();
    } catch (e) {
      setError(t(errorKey(e)));
      setBusy(false);
    }
  }

  return (
    <Screen title={line ? t("common.edit") : t("job.addLine")} onBack={onDone}>
      <Choices label={t("job.kind")} options={LINE_KINDS.map((k) => ({ value: k, label: t(`job.kinds.${k}`) }))} value={kind} onChange={setKind} />
      <Field label={t("job.description")} value={description} onChangeText={setDescription} maxLength={120} autoFocus={!line} />
      {suggestions.map((s) => (
        <Item
          key={s.description}
          title={s.description}
          subtitle={`${t(`job.kinds.${s.kind}`)} · ${formatNpr(s.unit_price_paisa, lang)}`}
          onPress={() => {
            setDescription(s.description);
            setKind(s.kind);
            setPrice(String(s.unit_price_paisa / 100));
            setSuggestions([]);
          }}
        />
      ))}
      <Field label={t("job.qty")} value={qty} onChangeText={setQty} keyboardType="decimal-pad" maxLength={7} />
      <Field label={t("job.price")} value={price} onChangeText={setPrice} keyboardType="decimal-pad" maxLength={12} />
      {kind === "part" && cost ? <CostNote cost={cost} price={price} qty={qty} source={source} lang={lang} /> : null}
      {kind === "part" ? (
        <>
          <Choices label={t("job.partSource")} options={PART_SOURCES.map((p) => ({ value: p, label: t(`job.sources.${p}`) }))} value={source} onChange={setSource} />
          {partSeller ? (
            <Note>{t("purchase.lineSeller", { seller: partSeller })}</Note>
          ) : sourceHasSeller(source) ? (
            <>
              <Field label={t("job.seller")} value={seller} onChangeText={setSeller} maxLength={80} />
              {sellerMatches.map((b) => (
                <Item key={b.id} title={b.name} subtitle={b.phone ? nationalPhone(b.phone) : undefined} onPress={() => setSeller(b.name)} />
              ))}
              <Note>{t("job.sellerBookNote")}</Note>
            </>
          ) : null}
          {more ? (
            <>
              <Field label={t("job.brand")} value={brand} onChangeText={setBrand} maxLength={40} />
              <Field label={t("job.partNumber")} value={partNo} onChangeText={setPartNo} autoCapitalize="characters" autoCorrect={false} maxLength={40} />
            </>
          ) : (
            <Button variant="link" title={t("job.moreDetails")} onPress={() => setMore(true)} />
          )}
          {partBefore ? <Check label={t("parts.needGet")} value={needGet} onChange={setNeedGet} /> : null}
        </>
      ) : null}
      {error ? <Note tone="danger">{error}</Note> : null}
      <Button title={t("common.save")} onPress={save} busy={busy} />
      {line ? <Button variant="link" title={t("job.deleteLine")} onPress={remove} /> : null}
    </Screen>
  );
}

/** In the line form, for owner, manager and cashier: what the part cost, and a warning when the bill is below it. */
function CostNote({ cost, price, qty, source, lang }: { cost: number; price: string; qty: string; source?: PartSource; lang: "ne" | "en" }) {
  const { t } = useTranslation();
  const unit = rupeesToPaisa(price);
  const q = Number(qty.replace(",", "."));
  const total = unit !== null && Number.isFinite(q) ? Math.round(unit * q) : null;
  const loss = total !== null && source !== "customer_brought" && total < cost ? cost - total : 0;
  return (
    <>
      <Note>{t("purchase.costNote", { amount: formatNpr(cost, lang) })}</Note>
      {loss > 0 ? <Note tone="danger">{`⚠ ${t("purchase.loss", { amount: formatNpr(loss, lang) })}`}</Note> : null}
    </>
  );
}

function DiscountForm({ job, onDone }: { job: Job; onDone: () => void }) {
  const { t } = useTranslation();
  const [value, setValue] = useState(job.discount_paisa ? String(job.discount_paisa / 100) : "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function save() {
    const paisa = value.trim() === "" ? 0 : rupeesToPaisa(value);
    if (paisa === null) return setError(t("errors.line.price"));
    setBusy(true);
    try {
      await updateJob(job.id, { discount_paisa: paisa });
      onDone();
    } catch (e) {
      setError(t(errorKey(e)));
      setBusy(false);
    }
  }

  return (
    <Screen title={t("job.discount")} onBack={onDone}>
      <Field label={t("job.discount")} value={value} onChangeText={setValue} keyboardType="decimal-pad" maxLength={12} autoFocus />
      {error ? <Note tone="danger">{error}</Note> : null}
      <Button title={t("common.save")} onPress={save} busy={busy} />
    </Screen>
  );
}

function DetailsForm({ job, staff, onDone }: { job: Job; staff: Staff[]; onDone: () => void }) {
  const { t } = useTranslation();
  const [complaint, setComplaint] = useState(job.complaint);
  const [odometer, setOdometer] = useState(job.odometer_km != null ? String(job.odometer_km) : "");
  const [notes, setNotes] = useState(job.notes ?? "");
  const [promised, setPromised] = useState<"keep" | "none" | "today" | "tomorrow">("keep");
  const [mechanic, setMechanic] = useState<string>(job.assigned_to ?? "none");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function save() {
    if (!complaint.trim()) return setError(t("errors.job.complaint"));
    const km = odometer.trim() === "" ? null : Number(odometer.trim());
    if (km !== null && (!Number.isInteger(km) || km < 0 || km > 2_000_000)) return setError(t("errors.job.odometer"));
    setBusy(true);
    try {
      await updateJob(job.id, {
        complaint: complaint.trim(),
        odometer_km: km,
        notes: notes.trim() || null,
        assigned_to: mechanic === "none" ? null : mechanic,
        ...(promised === "keep" ? {} : { promised_at: promised === "none" ? null : eveningIso(promised === "today" ? 0 : 1) }),
      });
      onDone();
    } catch (e) {
      setError(t(errorKey(e)));
      setBusy(false);
    }
  }

  return (
    <Screen title={t("job.editDetails")} onBack={onDone}>
      <Field label={t("job.complaint")} value={complaint} onChangeText={setComplaint} maxLength={500} multiline />
      <Note>{COMPLAINT_CHIPS.map((c) => t(`job.complaints.${c}`)).join(" · ")}</Note>
      <Field label={t("job.odometer")} value={odometer} onChangeText={setOdometer} keyboardType="number-pad" maxLength={7} />
      <Choices
        label={t("job.promised")}
        options={[
          ...(job.promised_at ? [{ value: "keep" as const, label: "✓" }] : []),
          ...(["none", "today", "tomorrow"] as const).map((p) => ({ value: p, label: t(`job.promisedOptions.${p}`) })),
        ]}
        value={promised}
        onChange={setPromised}
      />
      {staff.length > 1 ? (
        <Choices
          label={t("job.mechanic")}
          options={[{ value: "none", label: t("job.nobody") }, ...staff.map((s) => ({ value: s.user_id, label: s.display_name || t(`roles.${s.role}`) }))]}
          value={mechanic}
          onChange={setMechanic}
        />
      ) : null}
      <Field label={t("common.notes")} value={notes} onChangeText={setNotes} maxLength={1000} multiline />
      {error ? <Note tone="danger">{error}</Note> : null}
      <Button title={t("common.save")} onPress={save} busy={busy} />
    </Screen>
  );
}
