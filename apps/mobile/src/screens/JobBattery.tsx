import { BATTERY_METHODS, batteryReadingSchema, MAX_BATTERY_READINGS_PER_JOB, toNepaliDigits, type BatteryMethod, type JobStatus } from "@garage/core";
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Alert } from "react-native";
import { addBatteryReading, deleteBatteryReading, listJobBattery, type BatteryReading } from "../lib/battery";
import { errorKey } from "../lib/errors";
import { relTime, uiLang } from "../lib/format";
import { Button, Card, CardHeader, Choices, Field, LineRow, Note } from "../ui/kit";

/** Battery health on an EV/hybrid job (Foundations F6): asked, may be skipped. Needs internet, like photos. */
export function JobBattery({ job, canRemove }: { job: { id: string; org_id: string; status: JobStatus }; canRemove: boolean }) {
  const { t, i18n } = useTranslation();
  const lang = uiLang(i18n.language);
  const [readings, setReadings] = useState<BatteryReading[]>([]);
  const [adding, setAdding] = useState(false);
  const [soh, setSoh] = useState("");
  const [method, setMethod] = useState<BatteryMethod>("vehicle_display");
  const [device, setDevice] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const reload = useCallback(async () => {
    try {
      setReadings(await listJobBattery(job.id));
    } catch (e) {
      setError(t(errorKey(e)));
    }
  }, [job.id, t]);
  useEffect(() => {
    void reload();
  }, [reload]);

  const save = async () => {
    const parsed = batteryReadingSchema.safeParse({ sohPct: soh, method, device: method === "vehicle_display" ? undefined : device });
    if (!parsed.success) return setError(t(`errors.${parsed.error.issues[0]?.message ?? "generic"}`));
    setBusy(true);
    setError(null);
    try {
      await addBatteryReading(job.org_id, job.id, parsed.data);
      setAdding(false);
      setSoh("");
      setDevice("");
      await reload();
    } catch (e) {
      setError(t(errorKey(e)));
    } finally {
      setBusy(false);
    }
  };

  const remove = (r: BatteryReading) =>
    Alert.alert(t("battery.remove"), `${pct(r.soh_pct)}`, [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("common.yes"),
        style: "destructive",
        onPress: () => {
          deleteBatteryReading(r.id)
            .then(reload)
            .catch((e) => setError(t(errorKey(e))));
        },
      },
    ]);

  const pct = (n: number) => `${lang === "ne" ? toNepaliDigits(String(n)) : n}%`;
  const canAdd = job.status !== "cancelled" && readings.length < MAX_BATTERY_READINGS_PER_JOB;

  return (
    <Card>
      <CardHeader title={t("battery.title")} action={canAdd && !adding ? { label: t("battery.add"), onPress: () => setAdding(true) } : undefined} />
      {readings.length === 0 && !adding ? <Note>{t("battery.ask")}</Note> : null}
      {readings.map((r) => (
        <LineRow
          key={r.id}
          title={pct(r.soh_pct)}
          subtitle={[t(`battery.methods.${r.method}`), r.device ?? "", relTime(r.read_at, t, lang)].filter(Boolean).join(" · ")}
          amount={canRemove ? "✕" : ""}
          onPress={canRemove ? () => remove(r) : undefined}
        />
      ))}
      {adding ? (
        <>
          <Field label={t("battery.soh")} value={soh} onChangeText={setSoh} keyboardType="number-pad" maxLength={5} autoFocus />
          <Choices label={t("battery.method")} options={BATTERY_METHODS.map((m) => ({ value: m, label: t(`battery.methods.${m}`) }))} value={method} onChange={setMethod} />
          {method !== "vehicle_display" ? <Field label={t("battery.device")} value={device} onChangeText={setDevice} maxLength={60} /> : null}
          <Button title={t("common.save")} onPress={() => void save()} busy={busy} />
          <Button variant="link" title={t("common.cancel")} onPress={() => setAdding(false)} />
        </>
      ) : null}
      {error ? <Note tone="danger">{error}</Note> : null}
    </Card>
  );
}
