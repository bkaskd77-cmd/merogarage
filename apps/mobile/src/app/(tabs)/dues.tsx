import { AGE_BUCKETS, ageBucket, formatNpr, toNepaliDigits, udharoAgeDays, type AgeBucket } from "@garage/core";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, Linking, Share, StyleSheet, Text, View } from "react-native";
import { errorKey } from "../../lib/errors";
import { useOnlineAgain } from "../../lib/net";
import { bsDate, nationalPhone, uiLang } from "../../lib/format";
import { DUES_PAGE, duesAgeing, listDues, type AgeingRow, type DueRow } from "../../lib/payments";
import { useGarage } from "../../state/session";
import { Button, colors, Item, Note, Screen, type PillTone } from "../../ui/kit";
import { fonts, radius } from "../../ui/theme";

/**
 * "Payment due" (udharo): customers with unpaid delivered jobs, oldest first, grouped by the age of their oldest
 * unpaid job. On top: udharo now by age (0–30 / 31–60 / 61–90 / 90+ days). Each customer shows whether they
 * confirmed the balance on the receipt link, and whether their pay-by date has passed.
 */
export default function Dues() {
  const { t, i18n } = useTranslation();
  const lang = uiLang(i18n.language);
  const garage = useGarage();
  const online = useOnlineAgain();
  const [rows, setRows] = useState<DueRow[] | null>(null);
  const [ageing, setAgeing] = useState<AgeingRow[] | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    async (offset: number) => {
      if (!garage) return;
      try {
        const page = await listDues(garage.orgId, offset);
        setRows((prev) => (offset === 0 ? page : [...(prev ?? []), ...page]));
        setHasMore(page.length === DUES_PAGE);
        setError(null);
      } catch (e) {
        setError(t(errorKey(e)));
      }
      // The age summary is extra: if it fails (or the database is older), the list still shows.
      if (offset === 0) setAgeing(await duesAgeing(garage.orgId).catch(() => null));
    },
    [garage, t],
  );
  useFocusEffect(
    useCallback(() => {
      void load(0);
    }, [load, online]),
  );

  const remind = (r: DueRow) => {
    const values = {
      name: r.customer_name.split(" ")[0] ?? "",
      garage: garage?.orgName ?? "",
      amount: formatNpr(r.due_paisa, lang),
      date: r.pay_by ? bsDate(r.pay_by, lang) : "",
    };
    void Share.share({ message: t(r.pay_by ? "dues.remindMessagePayBy" : "dues.remindMessage", values) });
  };

  const showAgeing = !!ageing && ageing.some((a) => a.due_paisa > 0);
  let lastBucket: AgeBucket | null = null;

  return (
    <Screen title={t("dues.title")} back={false}>
      {error ? <Note tone="danger">{error}</Note> : null}
      {rows === null && !error ? <ActivityIndicator /> : null}
      {rows && rows.length === 0 ? <Note>{t("dues.none")}</Note> : null}
      {showAgeing ? <AgeTiles rows={ageing!} lang={lang} /> : null}
      {(rows ?? []).map((r) => {
        const bucket = ageBucket(udharoAgeDays(r.oldest_delivered_at));
        const header = bucket !== lastBucket ? <Text style={s.group}>{t(`dues.age.${bucket}`)}</Text> : null;
        lastBucket = bucket;
        return (
          <View key={r.customer_id} style={{ gap: 8 }}>
            {header}
            <DueItem r={r} lang={lang} onRemind={() => remind(r)} />
          </View>
        );
      })}
      {hasMore ? <Button variant="link" title={t("common.loadMore")} onPress={() => void load(rows?.length ?? 0)} /> : null}
    </Screen>
  );
}

const digitsFor = (lang: "ne" | "en") => (x: number | string) => (lang === "ne" ? toNepaliDigits(String(x)) : String(x));

function AgeTiles({ rows, lang }: { rows: AgeingRow[]; lang: "ne" | "en" }) {
  const { t } = useTranslation();
  const num = digitsFor(lang);
  const byBucket = new Map(rows.map((r) => [r.bucket, r]));
  return (
    <View style={s.tiles} accessibilityLabel={t("dues.ageTitle")}>
      {AGE_BUCKETS.map((b) => {
        const r = byBucket.get(b);
        const old = b === "90_plus" && (r?.due_paisa ?? 0) > 0;
        return (
          <View key={b} style={[s.tile, old && s.tileOld]}>
            <Text style={[s.tileLabel, old && s.tileOldText]}>{t(`dues.age.${b}`)}</Text>
            <Text style={[s.tileValue, old && s.tileOldText]}>{formatNpr(r?.due_paisa ?? 0, lang)}</Text>
            <Text style={[s.tileLabel, old && s.tileOldText]}>{t("dues.ageJobs", { n: num(r?.jobs ?? 0) })}</Text>
          </View>
        );
      })}
    </View>
  );
}

/** Confirmed / pay-by date passed / not confirmed. Nothing when the database is older and sends no confirmation fields. */
function confirmPill(r: DueRow, t: (k: string) => string): { label: string; tone: PillTone } | undefined {
  if (r.unconfirmed_jobs === undefined) return undefined;
  if (r.pay_by_passed) return { label: t("dues.payByPassed"), tone: "danger" };
  if (r.unconfirmed_jobs === 0) return { label: t("dues.confirmed"), tone: "ok" };
  return { label: t("dues.notConfirmed"), tone: "warn" };
}

function DueItem({ r, lang, onRemind }: { r: DueRow; lang: "ne" | "en"; onRemind: () => void }) {
  const { t } = useTranslation();
  const num = digitsFor(lang);
  const days = udharoAgeDays(r.oldest_delivered_at);
  const confirmed = r.confirmed_paisa ?? 0;
  return (
    <>
      <Item
        title={r.customer_name}
        right={formatNpr(r.due_paisa, lang)}
        pill={confirmPill(r, t)}
        subtitle={[
          nationalPhone(r.customer_phone),
          t("dues.since", { date: bsDate(r.oldest_delivered_at, lang), days: num(days) }),
          r.jobs_count > 1 ? t("dues.jobs", { n: num(r.jobs_count) }) : "",
          confirmed > 0 && confirmed < r.due_paisa ? t("dues.partConfirmed", { amount: formatNpr(confirmed, lang) }) : "",
          r.pay_by ? t("dues.payBy", { date: bsDate(r.pay_by, lang) }) : "",
        ]
          .filter(Boolean)
          .join(" · ")}
        onPress={() => router.push({ pathname: "/customer/[id]", params: { id: r.customer_id } })}
      />
      <View style={{ flexDirection: "row", gap: 10 }}>
        <View style={{ flex: 1 }}>
          <Button variant="outline" title={t("customer.call")} onPress={() => void Linking.openURL(`tel:${r.customer_phone}`)} />
        </View>
        <View style={{ flex: 1 }}>
          <Button variant="outline" title={t("dues.remind")} onPress={onRemind} />
        </View>
      </View>
    </>
  );
}

const s = StyleSheet.create({
  tiles: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  tile: { flexBasis: "47%", flexGrow: 1, backgroundColor: colors.warnBg, borderRadius: radius.card, paddingHorizontal: 12, paddingVertical: 10 },
  tileOld: { backgroundColor: colors.dangerBg },
  tileLabel: { fontFamily: fonts.regular, fontSize: 13, color: colors.warn },
  tileValue: { fontFamily: fonts.bold, fontSize: 18, color: colors.warn },
  tileOldText: { color: colors.danger },
  group: { fontFamily: fonts.semibold, fontSize: 14, color: colors.muted, marginTop: 6 },
});
