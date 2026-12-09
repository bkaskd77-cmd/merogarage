import { adToBs, BS_MONTHS_EN, BS_MONTHS_NE, canSeeCosts, formatBs, formatNpr, nepalDateBs, OPEN_STATUSES, toNepaliDigits } from "@garage/core";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { errorKey } from "../../lib/errors";
import { plateText, relTime, uiLang } from "../../lib/format";
import { peek, useOnlineAgain } from "../../lib/net";
import { markFirstScreen } from "../../lib/perf";
import { partsSummary } from "../../lib/parts";
import { listPaymentClaims, type PaymentClaim } from "../../lib/payments";
import { sellerDuesTotal } from "../../lib/purchases";
import { getTodaySummary, type TodaySummary } from "../../lib/today";
import { useGarage } from "../../state/session";
import { Button, Card, CardHeader, Fab, LineRow, Note, Row, Screen } from "../../ui/kit";
import { colors, fonts, lh, radius } from "../../ui/theme";

/** Today tab: money in today (owner/manager/cashier), jobs waiting, udharo, reminders. One server call. */
export default function Today() {
  const { t, i18n } = useTranslation();
  const lang = uiLang(i18n.language);
  const garage = useGarage();
  const [sum, setSum] = useState<TodaySummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [parts, setParts] = useState<{ open: number; late: number } | null>(null);
  const [owe, setOwe] = useState<{ sellers: number; due_paisa: number } | null>(null);
  const [claims, setClaims] = useState<PaymentClaim[]>([]);
  const num = (n: number) => (lang === "ne" ? toNepaliDigits(String(n)) : String(n));
  const orgId = garage?.orgId;
  const costs = !!garage && canSeeCosts(garage.role);
  const online = useOnlineAgain();
  useEffect(() => {
    if (sum) markFirstScreen();
  }, [sum]);

  useFocusEffect(
    useCallback(() => {
      if (!orgId) return;
      let live = true;
      void peek<TodaySummary>(`today:${orgId}`).then((saved) => live && saved && setSum((cur) => cur ?? saved));
      getTodaySummary(orgId)
        .then((s) => {
          if (!live) return;
          setSum(s);
          setError(null);
        })
        .catch((e) => live && setError(t(errorKey(e))));
      // Parts waiting is extra: if it fails (or the database is older), Today still shows.
      partsSummary(orgId)
        .then((p) => live && setParts(p))
        .catch(() => undefined);
      // Customers who say they paid by eSewa / Khalti / bank (extra too: an older database has none).
      listPaymentClaims(orgId)
        .then((c) => live && setClaims(c))
        .catch(() => undefined);
      if (costs) {
        sellerDuesTotal(orgId)
          .then((o) => live && setOwe(o))
          .catch(() => undefined);
      }
      return () => {
        live = false;
      };
    }, [orgId, costs, t, online]),
  );

  if (!garage) return null;
  const todayBs = nepalDateBs(new Date());
  const monthBs = sum?.money ? adToBs(sum.money.month_start) : null;
  const monthName = monthBs ? (lang === "ne" ? BS_MONTHS_NE : BS_MONTHS_EN)[monthBs.month - 1] : "";

  return (
    <Screen
      title={garage.orgName}
      subtitle={todayBs ? formatBs(todayBs, lang) : undefined}
      back={false}
      fab={<Fab label={t("job.fabNewJob")} onPress={() => router.push("/job/new")} />}
    >
      {error ? <Note tone="danger">{error}</Note> : null}
      {sum === null && !error ? <ActivityIndicator color={colors.primary} /> : null}
      {sum ? (
        <>
          {sum.money ? (
            <Card>
              <CardHeader title={t("today.money")} />
              <Text style={s.big}>{formatNpr(sum.money.today_paisa, lang)}</Text>
              <View style={s.split}>
                <Split label={t("today.cash")} value={formatNpr(sum.money.cash_paisa, lang)} />
                <Split label={t("today.qr")} value={formatNpr(sum.money.qr_paisa, lang)} />
                <Split label={t("today.bank")} value={formatNpr(sum.money.bank_paisa, lang)} />
              </View>
              <Row label={t("today.month", { month: monthName })} value={formatNpr(sum.money.month_paisa, lang)} strong />
              <Button variant="outline" title={t("reports.open")} onPress={() => router.push("/reports")} />
            </Card>
          ) : null}

          <Card>
            <CardHeader title={t("today.jobs")} action={{ label: t("dues.see"), onPress: () => router.navigate("/jobs") }} />
            <View style={s.split}>
              <Split label={t("today.newToday")} value={num(sum.jobs.new_today)} />
              <Split label={t("today.deliveredToday")} value={num(sum.jobs.delivered_today)} />
            </View>
            {OPEN_STATUSES.map((st) => (
              <Row key={st} label={t(`job.statuses.${st}`)} value={num(sum.jobs[st])} />
            ))}
            {sum.jobs.ready > 0 ? <Note tone="ok">{t("today.readyNote", { n: num(sum.jobs.ready) })}</Note> : null}
          </Card>

          {parts && parts.open > 0 ? (
            <Card>
              <CardHeader title={t("parts.todayCount", { n: num(parts.open) })} action={{ label: t("parts.open"), onPress: () => router.push("/parts") }} />
              {parts.late > 0 ? <Note tone="danger">{t("parts.todayLate", { n: num(parts.late) })}</Note> : null}
            </Card>
          ) : null}

          {claims.length > 0 ? (
            <Card>
              <CardHeader title={t("claims.todayTitle", { n: num(claims.length) })} />
              <Note>{t("claims.todayNote")}</Note>
              {claims.slice(0, 5).map((c) => (
                <LineRow
                  key={c.id}
                  title={`#${num(c.job_number)} · ${plateText(c.plate, lang)}`}
                  subtitle={`${c.customer_name} · ${t(`claims.methods.${c.method}`)} · ${relTime(c.claimed_at, t, lang)}`}
                  amount={formatNpr(c.amount_paisa, lang)}
                  onPress={() => router.push(`/job/${c.job_id}`)}
                />
              ))}
            </Card>
          ) : null}

          <Pressable onPress={() => router.navigate("/dues")} accessibilityRole="button" style={({ pressed }) => [s.tile, pressed && s.pressed]}>
            <View style={{ flex: 1 }}>
              <Text style={s.tileLabel}>{t("today.dues", { n: num(sum.dues.customers) })}</Text>
              <Text style={s.tileValue}>{formatNpr(sum.dues.due_paisa, lang)}</Text>
            </View>
            <Text style={s.tileLink}>{t("dues.see")}</Text>
          </Pressable>

          {costs && owe && owe.due_paisa > 0 ? (
            <Pressable onPress={() => router.push("/sellers")} accessibilityRole="button" style={({ pressed }) => [s.tile, s.tileOwe, pressed && s.pressed]}>
              <View style={{ flex: 1 }}>
                <Text style={[s.tileLabel, s.tileOweText]}>{t("sellers.youOwe", { n: num(owe.sellers) })}</Text>
                <Text style={[s.tileValue, s.tileOweText]}>{formatNpr(owe.due_paisa, lang)}</Text>
              </View>
              <Text style={[s.tileLink, s.tileOweText]}>{t("dues.see")}</Text>
            </Pressable>
          ) : null}

          <Card>
            <CardHeader title={t("reminders.title")} />
            {sum.reminders.due_today > 0 ? (
              <Button title={t("today.sendReminders", { n: num(sum.reminders.due_today) })} onPress={() => router.push("/reminders")} />
            ) : (
              <Note>{t("today.noReminders")}</Note>
            )}
            <Note>{t("reminders.stats", { sent: num(sum.reminders.sent_30d), back: num(sum.reminders.came_back_30d) })}</Note>
          </Card>
        </>
      ) : null}
    </Screen>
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
  big: { fontFamily: fonts.bold, fontSize: 30, color: colors.primary, lineHeight: lh(30) },
  split: { flexDirection: "row", gap: 8 },
  splitItem: { flex: 1, backgroundColor: colors.bg, borderRadius: radius.button, paddingVertical: 8, paddingHorizontal: 10 },
  splitLabel: { fontFamily: fonts.regular, fontSize: 13, color: colors.muted },
  splitValue: { fontFamily: fonts.bold, fontSize: 17, color: colors.text },
  tile: { backgroundColor: colors.warnBg, borderRadius: radius.card, paddingHorizontal: 14, paddingVertical: 12, flexDirection: "row", alignItems: "center" },
  tileLabel: { fontFamily: fonts.regular, fontSize: 13, color: colors.warn },
  tileValue: { fontFamily: fonts.bold, fontSize: 20, color: colors.warn },
  tileLink: { fontFamily: fonts.semibold, fontSize: 15, color: colors.warn },
  tileOwe: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border },
  tileOweText: { color: colors.text },
  pressed: { opacity: 0.8 },
});
