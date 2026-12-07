import { toNepaliDigits } from "@garage/core";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator } from "react-native";
import { errorKey } from "../lib/errors";
import { bsDate, plateText, uiLang } from "../lib/format";
import { useOnlineAgain } from "../lib/net";
import { listOpenParts, OPEN_PARTS_PAGE, type OpenPart } from "../lib/parts";
import { useGarage } from "../state/session";
import { Button, Item, Note, Screen } from "../ui/kit";

/** Parts desk, Part A: every part the garage is still waiting for, late ones first. Tap one to open its job. */
export default function PartsList() {
  const { t, i18n } = useTranslation();
  const lang = uiLang(i18n.language);
  const garage = useGarage();
  const online = useOnlineAgain();
  const [rows, setRows] = useState<OpenPart[] | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const num = (n: number) => (lang === "ne" ? toNepaliDigits(String(n)) : String(n));

  const load = useCallback(
    async (offset: number) => {
      if (!garage) return;
      try {
        const page = await listOpenParts(garage.orgId, offset);
        setRows((prev) => (offset === 0 ? page : [...(prev ?? []), ...page]));
        setHasMore(page.length === OPEN_PARTS_PAGE);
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

  return (
    <Screen title={t("parts.listTitle")}>
      {error ? <Note tone="danger">{error}</Note> : null}
      {rows === null && !error ? <ActivityIndicator /> : null}
      {rows && rows.length === 0 ? <Note>{t("parts.listNone")}</Note> : null}
      {(rows ?? []).map((p) => (
        <Item
          key={p.id}
          title={`${p.name}${p.qty !== 1 ? ` × ${num(p.qty)}` : ""}`}
          subtitle={[
            plateText(p.plate, lang),
            t("parts.jobNo", { n: num(p.job_number) }),
            p.expected_on ? t("parts.expected", { date: bsDate(p.expected_on, lang) }) : "",
            p.seller_name ? t("parts.from", { seller: p.seller_name }) : "",
          ]
            .filter(Boolean)
            .join(" · ")}
          pill={p.late ? { label: t("parts.late"), tone: "danger" } : { label: t(`parts.statuses.${p.status}`), tone: p.status === "ordered" ? "info" : "muted" }}
          onPress={() => router.push(`/job/${p.job_id}`)}
        />
      ))}
      {hasMore ? <Button variant="link" title={t("common.loadMore")} onPress={() => void load(rows?.length ?? 0)} /> : null}
    </Screen>
  );
}
