import { adToBs, CONSENT_PURPOSES, DEFAULT_SHARE_DAYS, docNumberLabel, formatBs, formatNpr, toNepaliDigits, type ConsentPurpose } from "@garage/core";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { Alert, Linking } from "react-native";
import { errorKey } from "../../lib/errors";
import { bsDate, uiLang, vehicleLine } from "../../lib/format";
import { useOnlineAgain } from "../../lib/net";
import {
  grantHistoryShare,
  myVehicleGarages,
  myVehicleJobs,
  myVehicles,
  removeMyVehicle,
  stopHistoryShare,
  type MyGarage,
  type MyJob,
  type MyVehicle,
} from "../../lib/owner";
import { Button, Card, CardHeader, Choices, LineRow, Note, Screen } from "../../ui/kit";

/** One of my vehicles: renewal dates, my service history at every garage, and sharing it with a garage. */
export default function OwnerVehicle() {
  const { t, i18n } = useTranslation();
  const lang = uiLang(i18n.language);
  const { id } = useLocalSearchParams<{ id: string }>();
  const online = useOnlineAgain();
  const [v, setV] = useState<MyVehicle | null>(null);
  const [jobs, setJobs] = useState<MyJob[]>([]);
  const [garages, setGarages] = useState<MyGarage[]>([]);
  const [sharing, setSharing] = useState<MyGarage | null>(null);
  const [purpose, setPurpose] = useState<ConsentPurpose>("service");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const reload = useCallback(async () => {
    try {
      const [all, j, g] = await Promise.all([myVehicles(), myVehicleJobs(id).catch(() => []), myVehicleGarages(id).catch(() => [])]);
      setV(all.find((x) => x.global_vehicle_id === id) ?? null);
      setJobs(j);
      setGarages(g);
    } catch (e) {
      setError(t(errorKey(e)));
    }
  }, [id, t]);
  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload, online]),
  );

  const run = async (fn: () => Promise<unknown>) => {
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
  const share = (g: MyGarage) =>
    run(async () => {
      await grantHistoryShare(id, g.org_id, purpose, DEFAULT_SHARE_DAYS);
      setSharing(null);
    });
  const stop = (g: MyGarage) =>
    Alert.alert(t("owner.stopTitle"), g.garage, [
      { text: t("common.cancel"), style: "cancel" },
      { text: t("owner.stop"), style: "destructive", onPress: () => void run(() => stopHistoryShare(id, g.org_id)) },
    ]);
  const remove = () =>
    Alert.alert(t("owner.removeTitle"), t("owner.removeConfirm"), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("common.yes"),
        style: "destructive",
        onPress: () => void run(async () => {
          await removeMyVehicle(id);
          router.back();
        }),
      },
    ]);

  const num = (n: number) => (lang === "ne" ? toNepaliDigits(String(n)) : String(n));
  const dateText = (iso: string | null | undefined) => {
    const bs = iso ? adToBs(iso) : null;
    return bs ? formatBs(bs, lang) : t("reminders.notSet");
  };

  return (
    <Screen title={v?.plate ?? t("owner.title")} subtitle={v ? vehicleLine(v.attributes, t) : undefined}>
      {error ? <Note tone="danger">{error}</Note> : null}

      <Card>
        <CardHeader title={t("owner.renewals")} />
        <LineRow title={t("reminders.bluebookDate")} subtitle={dateText(v?.attributes.bluebook_expiry)} amount="" />
        <LineRow title={t("reminders.insuranceDate")} subtitle={dateText(v?.attributes.insurance_expiry)} amount="" />
      </Card>

      <Card>
        <CardHeader title={t("owner.history")} />
        {jobs.length === 0 ? <Note>{t("vehicle.noJobs")}</Note> : null}
        {jobs.map((j) => (
          <LineRow
            key={`${j.garage}-${j.number}-${j.created_at}`}
            title={`${j.garage} · #${num(j.number)}`}
            subtitle={[
              bsDate(j.delivered_at ?? j.created_at, lang),
              t(`job.statuses.${j.status}`),
              j.odometer_km != null ? t("vehicle.km", { n: num(j.odometer_km) }) : "",
              j.receipt_no != null && j.receipt_fy != null ? docNumberLabel("receipt", j.receipt_fy, j.receipt_no, lang) : "",
              j.balance_paisa > 0 && j.status === "delivered" ? t("owner.due", { amount: formatNpr(j.balance_paisa, lang) }) : "",
              j.complaint,
            ]
              .filter(Boolean)
              .join(" · ")}
            amount={j.total_paisa > 0 ? formatNpr(j.total_paisa, lang) : ""}
            onPress={() => void Linking.openURL(`tel:${j.garage_phone}`)}
          />
        ))}
      </Card>

      <Card>
        <CardHeader title={t("owner.shareTitle")} />
        <Note>{t("owner.shareHelp", { days: num(DEFAULT_SHARE_DAYS) })}</Note>
        {garages.map((g) => (
          <LineRow
            key={g.org_id}
            title={g.garage}
            subtitle={g.shared_until ? t("owner.sharedUntil", { date: bsDate(g.shared_until, lang) }) : t("owner.notShared")}
            amount={g.shared_until ? t("owner.stop") : t("owner.share")}
            onPress={() => (g.shared_until ? stop(g) : setSharing(g))}
          />
        ))}
        {sharing ? (
          <>
            <Choices
              label={t("owner.purpose")}
              options={CONSENT_PURPOSES.map((p) => ({ value: p, label: t(`owner.purposes.${p}`) }))}
              value={purpose}
              onChange={setPurpose}
            />
            <Button title={t("owner.shareWith", { garage: sharing.garage, days: num(DEFAULT_SHARE_DAYS) })} onPress={() => void share(sharing)} busy={busy} />
            <Button variant="link" title={t("common.cancel")} onPress={() => setSharing(null)} />
          </>
        ) : null}
      </Card>

      <Button variant="link" title={t("owner.removeTitle")} onPress={remove} />
    </Screen>
  );
}
