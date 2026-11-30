import { daysOverdue, formatNpr } from "@garage/core";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, Linking, Share, View } from "react-native";
import { errorKey } from "../../lib/errors";
import { useOnlineAgain } from "../../lib/net";
import { bsDate, nationalPhone, uiLang } from "../../lib/format";
import { DUES_PAGE, listDues, type DueRow } from "../../lib/payments";
import { useGarage } from "../../state/session";
import { Button, Item, Note, Screen } from "../../ui/kit";

/** "Payment due" (udharo): customers with unpaid delivered jobs, oldest first. */
export default function Dues() {
  const { t, i18n } = useTranslation();
  const lang = uiLang(i18n.language);
  const garage = useGarage();
  const online = useOnlineAgain();
  const [rows, setRows] = useState<DueRow[] | null>(null);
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
    },
    [garage, t],
  );
  useFocusEffect(
    useCallback(() => {
      void load(0);
    }, [load, online]),
  );

  const remind = (r: DueRow) =>
    void Share.share({
      message: t("dues.remindMessage", {
        name: r.customer_name.split(" ")[0] ?? "",
        garage: garage?.orgName ?? "",
        amount: formatNpr(r.due_paisa, lang),
      }),
    });

  return (
    <Screen title={t("dues.title")} back={false}>
      {error ? <Note tone="danger">{error}</Note> : null}
      {rows === null && !error ? <ActivityIndicator /> : null}
      {rows && rows.length === 0 ? <Note>{t("dues.none")}</Note> : null}
      {(rows ?? []).map((r) => (
        <DueItem key={r.customer_id} r={r} lang={lang} onRemind={() => remind(r)} />
      ))}
      {hasMore ? <Button variant="link" title={t("common.loadMore")} onPress={() => void load(rows?.length ?? 0)} /> : null}
    </Screen>
  );
}

function DueItem({ r, lang, onRemind }: { r: DueRow; lang: "ne" | "en"; onRemind: () => void }) {
  const { t } = useTranslation();
  const days = daysOverdue(r.oldest_delivered_at);
  return (
    <>
      <Item
        title={r.customer_name}
        right={formatNpr(r.due_paisa, lang)}
        subtitle={[
          nationalPhone(r.customer_phone),
          t("dues.since", { date: bsDate(r.oldest_delivered_at, lang), days: lang === "ne" ? String(days).replace(/[0-9]/g, (x) => String.fromCharCode(0x0966 + Number(x))) : days }),
          r.jobs_count > 1 ? t("dues.jobs", { n: r.jobs_count }) : "",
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
