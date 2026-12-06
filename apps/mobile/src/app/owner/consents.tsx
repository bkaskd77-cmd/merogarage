import { consentState, toNepaliDigits } from "@garage/core";
import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { Alert } from "react-native";
import { errorKey } from "../../lib/errors";
import { bsDate, relTime, uiLang } from "../../lib/format";
import { useOnlineAgain } from "../../lib/net";
import { myConsents, withdrawConsent, type MyConsent } from "../../lib/owner";
import { Card, LineRow, Note, Screen } from "../../ui/kit";

/** Everything I agreed to: history shared with garages (and how often it was looked at), garages' reminders. */
export default function OwnerConsents() {
  const { t, i18n } = useTranslation();
  const lang = uiLang(i18n.language);
  const online = useOnlineAgain();
  const [list, setList] = useState<MyConsent[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      setList(await myConsents());
      setError(null);
    } catch (e) {
      setList((l) => l ?? []);
      setError(t(errorKey(e)));
    }
  }, [t]);
  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload, online]),
  );

  const num = (n: number) => (lang === "ne" ? toNepaliDigits(String(n)) : String(n));
  const stop = (c: MyConsent) =>
    Alert.alert(t(c.kind === "reminders" ? "owner.stopReminders" : "owner.stopTitle"), c.garage, [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("owner.stop"),
        style: "destructive",
        onPress: () => {
          withdrawConsent(c)
            .then(reload)
            .catch((e) => setError(t(errorKey(e))));
        },
      },
    ]);

  const line = (c: MyConsent) => {
    const state = consentState(c);
    const status =
      state === "withdrawn"
        ? t("owner.stopped", { date: bsDate(c.withdrawn_at!, lang) })
        : state === "expired"
          ? t("owner.ended")
          : c.expires_at
            ? t("owner.sharedUntil", { date: bsDate(c.expires_at, lang) })
            : t("owner.active");
    const seen = c.kind === "vehicle_history" ? (c.uses ? t("owner.seen", { n: num(c.uses), when: relTime(c.last_used_at!, t, lang) }) : t("owner.notSeen")) : "";
    return [c.plate ?? "", c.purpose ? t(`owner.purposes.${c.purpose}`) : "", status, seen].filter(Boolean).join(" · ");
  };

  return (
    <Screen title={t("owner.consentsTitle")}>
      <Note>{t("owner.consentsHelp")}</Note>
      {error ? <Note tone="danger">{error}</Note> : null}
      {list && list.length === 0 ? <Note>{t("owner.noConsents")}</Note> : null}
      <Card>
        {(list ?? []).map((c) => (
          <LineRow
            key={`${c.kind}-${c.id}`}
            title={t(c.kind === "reminders" ? "owner.remindersFrom" : "owner.historyWith", { garage: c.garage })}
            subtitle={line(c)}
            amount={consentState(c) === "active" ? t("owner.stop") : ""}
            onPress={consentState(c) === "active" ? () => stop(c) : undefined}
          />
        ))}
      </Card>
    </Screen>
  );
}
