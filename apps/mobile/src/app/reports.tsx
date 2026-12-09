import {
  AGE_BUCKETS,
  BS_MONTHS_EN,
  BS_MONTHS_NE,
  currentPeriod,
  fiscalYearLabel,
  formatNpr,
  periodRange,
  shiftPeriod,
  toNepaliDigits,
  type ReportPeriod,
} from "@garage/core";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { errorKey } from "../lib/errors";
import { uiLang } from "../lib/format";
import { useOnlineAgain } from "../lib/net";
import { pdfFileName } from "../lib/pdf-name";
import { avgDaysText, type GarageReport, type ReportLabels, type ServiceStat } from "../lib/report-html";
import { getGarageReport, shareReportPdf } from "../lib/reports";
import { useGarage } from "../state/session";
import { Button, Card, CardHeader, colors, LineRow, Note, Row, Screen, Tabs } from "../ui/kit";
import { fonts, lh, radius } from "../ui/theme";

/**
 * Reports (Garage depth, Part C): one BS month (default this month) or a whole fiscal year. Money received,
 * work billed, jobs, udharo and top services, and a one-page PDF to share. Owner, manager and cashier only
 * (the database refuses everyone else). Totals only: no customer names or phones.
 */
const ALLOWED = new Set(["owner", "manager", "cashier"]);

export default function Reports() {
  const { t, i18n } = useTranslation();
  const lang = uiLang(i18n.language);
  const garage = useGarage();
  const online = useOnlineAgain();
  const [period, setPeriod] = useState<ReportPeriod>(() => currentPeriod("month"));
  const [report, setReport] = useState<GarageReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [top, setTop] = useState<"count" | "amount">("count");
  const allowed = !!garage && ALLOWED.has(garage.role);

  useEffect(() => {
    if (!garage || !allowed) return;
    let live = true;
    setReport(null);
    setError(null);
    getGarageReport(garage.orgId, periodRange(period))
      .then((r) => live && setReport(r))
      .catch((e) => live && setError(t(errorKey(e))));
    return () => {
      live = false;
    };
  }, [garage, allowed, period, online, t]);

  const num = (x: number | string) => (lang === "ne" ? toNepaliDigits(String(x)) : String(x));
  const money = (p: number) => formatNpr(p, lang);
  const periodText =
    period.kind === "month"
      ? `${(lang === "ne" ? BS_MONTHS_NE : BS_MONTHS_EN)[period.month - 1]} ${num(period.year)}`
      : t("reports.fyLabel", { fy: fiscalYearLabel(period.fy, lang) });
  const fileName = pdfFileName(period.kind === "month" ? `report ${period.year}-${String(period.month).padStart(2, "0")}` : `report FY ${fiscalYearLabel(period.fy, "en")}`);
  const earlier = shiftPeriod(period, -1);
  const later = shiftPeriod(period, 1);

  const labels = (): ReportLabels => ({
    title: t("reports.pdfTitle"),
    period: t("reports.period"),
    printed: t("reports.printed"),
    money: t("reports.money"),
    total: t("reports.total"),
    cash: t("reports.cash"),
    qr: t("reports.qr"),
    bank: t("reports.bank"),
    udharoCollected: t("reports.udharoCollected"),
    billed: t("reports.billed"),
    labour: t("reports.labour"),
    parts: t("reports.parts"),
    other: t("reports.other"),
    discount: t("reports.discount"),
    jobs: t("reports.jobs"),
    newJobs: t("reports.newJobs"),
    delivered: t("reports.delivered"),
    avgDays: t("reports.avgDays"),
    days: t("reports.days"),
    udharo: t("reports.udharo"),
    newUdharo: t("reports.newUdharo"),
    collected: t("reports.collected"),
    udharoNow: t("reports.udharoNow"),
    age: { "0_30": t("dues.age.0_30"), "31_60": t("dues.age.31_60"), "61_90": t("dues.age.61_90"), "90_plus": t("dues.age.90_plus") },
    ageJobs: t("reports.ageJobs"),
    confirmed: t("reports.confirmed"),
    byCount: `${t("reports.topServices")} · ${t("reports.byCount")}`,
    byAmount: `${t("reports.topServices")} · ${t("reports.byAmount")}`,
    service: t("reports.service"),
    times: t("reports.times"),
    amount: t("reports.amount"),
    none: t("reports.none"),
    privacy: t("reports.privacy"),
    footer: t("reports.footer"),
  });

  const share = async () => {
    if (!report || !garage) return;
    setBusy(true);
    setError(null);
    try {
      await shareReportPdf(report, { garage: garage.orgName, period: periodText, printedAt: new Date() }, lang, labels(), fileName);
    } catch (e) {
      // Dev only: the native message (no customer data) so a failing step can be found in the Metro log.
      if (__DEV__) console.warn("report pdf failed:", (e as { code?: string })?.code, String((e as Error)?.message ?? e));
      setError(t(errorKey(e)));
    } finally {
      setBusy(false);
    }
  };

  if (!allowed) {
    return (
      <Screen title={t("reports.title")}>
        <Note tone="warn">{t("reports.notAllowed")}</Note>
      </Screen>
    );
  }

  const services: ServiceStat[] = report ? (top === "count" ? report.top_services.by_count : report.top_services.by_amount) : [];
  const ageing = report ? new Map(report.udharo.now.map((a) => [a.bucket, a])) : null;

  return (
    <Screen title={t("reports.title")} subtitle={garage?.orgName}>
      <Tabs
        tabs={[
          { value: "month", label: t("reports.month") },
          { value: "fy", label: t("reports.fiscalYear") },
        ]}
        value={period.kind}
        onChange={(k) => k !== period.kind && setPeriod(currentPeriod(k))}
      />
      <View style={s.picker}>
        <Step label={`‹ ${t("reports.earlier")}`} onPress={earlier ? () => setPeriod(earlier) : undefined} />
        <Text style={s.period} accessibilityRole="header">
          {periodText}
        </Text>
        <Step label={`${t("reports.later")} ›`} onPress={later ? () => setPeriod(later) : undefined} />
      </View>
      {error ? <Note tone="danger">{error}</Note> : null}
      {!report && !error ? <ActivityIndicator color={colors.primary} /> : null}
      {report ? (
        <>
          <Button variant="outline" title={t("reports.sharePdf")} onPress={() => void share()} busy={busy} />

          <Card>
            <CardHeader title={t("reports.money")} />
            <Text style={s.big}>{money(report.money.total_paisa)}</Text>
            <View style={s.split}>
              <Split label={t("reports.cash")} value={money(report.money.cash_paisa)} />
              <Split label={t("reports.qr")} value={money(report.money.qr_paisa)} />
              <Split label={t("reports.bank")} value={money(report.money.bank_paisa)} />
            </View>
            <Row label={t("reports.udharoCollected")} value={money(report.money.udharo_collected_paisa)} />
          </Card>

          <Card>
            <CardHeader title={t("reports.billed")} />
            <Row label={t("reports.total")} value={money(report.billed.total_paisa)} strong />
            <Row label={t("reports.labour")} value={money(report.billed.labour_paisa)} />
            <Row label={t("reports.parts")} value={money(report.billed.parts_paisa)} />
            {report.billed.other_paisa > 0 ? <Row label={t("reports.other")} value={money(report.billed.other_paisa)} /> : null}
            {report.billed.discount_paisa > 0 ? <Row label={t("reports.discount")} value={`- ${money(report.billed.discount_paisa)}`} /> : null}
          </Card>

          <Card>
            <CardHeader title={t("reports.jobs")} />
            <Row label={t("reports.newJobs")} value={num(report.jobs.new)} />
            <Row label={t("reports.delivered")} value={num(report.jobs.delivered)} />
            <Row label={t("reports.avgDays")} value={avgDaysText(report.jobs.avg_days_to_deliver, lang, t("reports.days"))} />
          </Card>

          <Card>
            <CardHeader title={t("reports.udharo")} />
            <Row label={t("reports.newUdharo")} value={money(report.udharo.new_paisa)} />
            <Row label={t("reports.collected")} value={money(report.udharo.collected_paisa)} />
            <Text style={s.sub}>{t("reports.udharoNow")}</Text>
            {AGE_BUCKETS.map((b) => {
              const a = ageing?.get(b);
              return (
                <LineRow
                  key={b}
                  title={t(`dues.age.${b}`)}
                  subtitle={[t("dues.ageJobs", { n: num(a?.jobs ?? 0) }), a && a.confirmed_paisa > 0 ? t("reports.confirmedOf", { amount: money(a.confirmed_paisa) }) : ""]
                    .filter(Boolean)
                    .join(" · ")}
                  amount={money(a?.due_paisa ?? 0)}
                />
              );
            })}
          </Card>

          <Card>
            <CardHeader title={t("reports.topServices")} />
            <Tabs
              tabs={[
                { value: "count", label: t("reports.byCount") },
                { value: "amount", label: t("reports.byAmount") },
              ]}
              value={top}
              onChange={setTop}
            />
            {services.length === 0 ? <Note>{t("reports.none")}</Note> : null}
            {services.map((sv, i) => (
              <LineRow key={`${sv.label}-${i}`} title={`${num(i + 1)}. ${sv.label}`} subtitle={t("reports.timesN", { n: num(sv.times) })} amount={money(sv.amount_paisa)} />
            ))}
          </Card>

          <Note>{t("reports.note")}</Note>
        </>
      ) : null}
    </Screen>
  );
}

function Step({ label, onPress }: { label: string; onPress?: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole="button"
      accessibilityState={{ disabled: !onPress }}
      style={({ pressed }) => [s.step, pressed && s.pressed]}
    >
      <Text style={[s.stepText, !onPress && s.stepOff]}>{label}</Text>
    </Pressable>
  );
}

function Split({ label, value }: { label: string; value: string }) {
  return (
    <View style={s.splitItem}>
      <Text style={s.splitLabel}>{label}</Text>
      <Text style={s.splitValue}>{value}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  picker: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  period: { flex: 1, textAlign: "center", fontFamily: fonts.bold, fontSize: 18, color: colors.text },
  step: { minHeight: 44, minWidth: 88, justifyContent: "center", paddingHorizontal: 8, borderRadius: radius.button },
  pressed: { opacity: 0.6 },
  stepText: { fontFamily: fonts.semibold, fontSize: 15, color: colors.primary, textAlign: "center" },
  stepOff: { color: colors.border },
  big: { fontFamily: fonts.bold, fontSize: 30, color: colors.primary, lineHeight: lh(30) },
  split: { flexDirection: "row", gap: 8 },
  splitItem: { flex: 1, backgroundColor: colors.bg, borderRadius: radius.button, paddingVertical: 8, paddingHorizontal: 10 },
  splitLabel: { fontFamily: fonts.regular, fontSize: 13, color: colors.muted },
  splitValue: { fontFamily: fonts.bold, fontSize: 15, color: colors.text },
  sub: { fontFamily: fonts.semibold, fontSize: 14, color: colors.muted, marginTop: 8 },
});
