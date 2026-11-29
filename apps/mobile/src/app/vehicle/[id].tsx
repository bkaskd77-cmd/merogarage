import {
  adToBs,
  can,
  formatBs,
  formatNpr,
  FUELS,
  isRecognizedPlate,
  nepalMobileSchema,
  plateSchema,
  toNepaliDigits,
  VEHICLE_KINDS,
  vehicleAttributesSchema,
  type Fuel,
  type VehicleKind,
} from "@garage/core";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, Alert, Linking } from "react-native";
import { errorKey } from "../../lib/errors";
import { nationalPhone, plateText, relTime, uiLang, vehicleLine } from "../../lib/format";
import { listVehicleJobs, type VehicleJobRow } from "../../lib/jobs";
import { getVehicleConsent, listVehicleReminders, setServiceReminder, type VehicleReminder } from "../../lib/reminders";
import { archiveVehicle, changeOwner, getVehicle, updateVehicle, type Vehicle } from "../../lib/vehicles";
import { useGarage } from "../../state/session";
import { Button, Card, CardHeader, Choices, Field, IconButton, LineRow, Note, Row, Screen } from "../../ui/kit";

type Mode = "view" | "edit" | "owner";

export default function VehiclePage() {
  const { t, i18n } = useTranslation();
  const lang = uiLang(i18n.language);
  const { id, notice } = useLocalSearchParams<{ id: string; notice?: string }>();
  const garage = useGarage();
  const [v, setV] = useState<Vehicle | null | undefined>(undefined);
  const [mode, setMode] = useState<Mode>("view");
  const [error, setError] = useState<string | null>(null);
  const [jobs, setJobs] = useState<VehicleJobRow[]>([]);
  const [rems, setRems] = useState<VehicleReminder[]>([]);
  const [consent, setConsent] = useState<boolean | null>(null);
  const [pickService, setPickService] = useState(false);

  const reload = useCallback(async () => {
    try {
      const [vehicle, history, reminders] = await Promise.all([getVehicle(id), listVehicleJobs(id), listVehicleReminders(id)]);
      setJobs(history);
      setRems(reminders);
      setConsent(vehicle?.customer ? await getVehicleConsent(vehicle.customer.id) : null);
      setV(vehicle);
    } catch (e) {
      setError(t(errorKey(e)));
      setV(null);
    }
  }, [id, t]);
  // Reload when coming back (e.g. after opening a new job for this vehicle).
  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload]),
  );

  if (v === undefined) return <ActivityIndicator style={{ flex: 1 }} size="large" />;
  if (v === null) {
    return (
      <Screen title={t("vehicle.title")}>
        <Note tone="danger">{error ?? t("errors.notFound")}</Note>
      </Screen>
    );
  }

  const done = async () => {
    setMode("view");
    await reload();
  };
  if (mode === "edit") return <EditVehicle v={v} onDone={done} />;
  if (mode === "owner") return <ChangeOwner v={v} onDone={done} />;

  const canArchive = !!garage && can(garage.role, "customer.archive");
  const num = (n: number) => (lang === "ne" ? toNepaliDigits(String(n)) : String(n));
  const service = rems.find((r) => r.kind === "service");
  const serviceBs = service ? adToBs(service.remind_on) : null;
  const changeService = async (days: number | null) => {
    setError(null);
    try {
      await setServiceReminder(v.id, days);
      setPickService(false);
      setRems(await listVehicleReminders(v.id));
    } catch (e) {
      setError(t(errorKey(e)));
    }
  };
  const archive = () =>
    Alert.alert(t("vehicle.archive"), t("vehicle.archiveConfirm"), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("common.yes"),
        style: "destructive",
        onPress: () => {
          archiveVehicle(v.id)
            .then(() => router.back())
            .catch((e) => setError(t(errorKey(e))));
        },
      },
    ]);

  return (
    <Screen
      title={plateText(v.identifier_key, lang)}
      subtitle={[vehicleLine(v.attributes, t), v.attributes.fuel ? t(`vehicle.fuels.${v.attributes.fuel}`) : ""].filter(Boolean).join(" · ")}
      right={v.customer ? <IconButton icon="phone" label={`${t("customer.call")} ${nationalPhone(v.customer.phone)}`} onPress={() => void Linking.openURL(`tel:${v.customer!.phone}`)} /> : undefined}
    >
      {notice === "exists" ? <Note tone="ok">{t("vehicle.alreadySaved")}</Note> : null}
      {!isRecognizedPlate(v.identifier_key) ? <Note tone="warn">{t("vehicle.checkPlate")}</Note> : null}
      {error ? <Note tone="danger">{error}</Note> : null}
      {v.customer ? (
        <Button
          title={t("job.newJob")}
          onPress={() =>
            router.push({
              pathname: "/job/new",
              params: { assetId: v.id, customerId: v.customer!.id, plateKey: v.identifier_key, customerName: v.customer!.name },
            })
          }
        />
      ) : null}
      {v.customer ? (
        <Card>
          <CardHeader title={t("vehicle.owner")} action={{ label: t("vehicle.changeOwnerShort"), onPress: () => setMode("owner") }} />
          <LineRow
            title={v.customer.name}
            subtitle={nationalPhone(v.customer.phone)}
            amount="›"
            onPress={() => router.push({ pathname: "/customer/[id]", params: { id: v.customer!.id } })}
          />
        </Card>
      ) : null}
      <Card>
        <CardHeader title={t("reminders.settingsTitle")} action={{ label: t("reminders.change"), onPress: () => setPickService(!pickService) }} />
        <Row label={t("reminders.nextService")} value={serviceBs ? formatBs(serviceBs, lang) : t("reminders.notSet")} />
        {pickService ? (
          <>
            <Choices
              label={t("reminders.nextService")}
              options={[30, 60, 90, 180].map((d) => ({ value: String(d), label: t("reminders.inMonths", { n: num(d / 30) }) }))}
              value={undefined}
              onChange={(d) => void changeService(Number(d))}
            />
            {service ? <Button variant="link" title={t("reminders.remove")} onPress={() => void changeService(null)} /> : null}
          </>
        ) : null}
        {consent === false ? <Note tone="warn">{t("reminders.noConsent")}</Note> : null}
      </Card>
      <Card>
        <CardHeader title={t("vehicle.title")} action={{ label: t("common.edit"), onPress: () => setMode("edit") }} />
        <Note>{[vehicleLine(v.attributes, t), v.attributes.fuel ? t(`vehicle.fuels.${v.attributes.fuel}`) : ""].filter(Boolean).join(" · ") || "—"}</Note>
        {v.notes ? <Note>{v.notes}</Note> : null}
      </Card>
      <Card>
        <CardHeader title={t("vehicle.history")} />
        {jobs.length === 0 ? <Note>{t("vehicle.noJobs")}</Note> : null}
        {jobs.map((j) => (
          <LineRow
            key={j.id}
            title={`#${j.number} · ${j.complaint}`}
            subtitle={[t(`job.statuses.${j.status}`), relTime(j.created_at, t, lang)].join(" · ")}
            amount={j.total_paisa > 0 ? formatNpr(j.total_paisa, lang) : "›"}
            onPress={() => router.push({ pathname: "/job/[id]", params: { id: j.id } })}
          />
        ))}
      </Card>
      {canArchive ? <Button variant="link" title={t("vehicle.archive")} onPress={archive} /> : null}
    </Screen>
  );
}

function EditVehicle({ v, onDone }: { v: Vehicle; onDone: () => void }) {
  const { t } = useTranslation();
  const [plate, setPlate] = useState(v.identifier_raw);
  const [kind, setKind] = useState<VehicleKind>(v.attributes.kind ?? "two_wheeler");
  const [fuel, setFuel] = useState<Fuel>(v.attributes.fuel ?? "petrol");
  const [make, setMake] = useState(v.attributes.make ?? "");
  const [model, setModel] = useState(v.attributes.model ?? "");
  const [notes, setNotes] = useState(v.notes ?? "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function save() {
    const p = plateSchema.safeParse(plate);
    const a = vehicleAttributesSchema.safeParse({ kind, fuel, make: make.trim() || undefined, model: model.trim() || undefined });
    if (!p.success) return setError(t("errors.plate.invalid"));
    if (!a.success) return setError(t("errors.vehicle.invalid"));
    setBusy(true);
    try {
      await updateVehicle(v.id, { identifier_raw: p.data.raw, attributes: a.data, notes: notes.trim() || null });
      onDone();
    } catch (e) {
      setError(t(errorKey(e)));
      setBusy(false);
    }
  }

  return (
    <Screen title={t("common.edit")} onBack={onDone}>
      <Field label={t("vehicle.plate")} value={plate} onChangeText={setPlate} autoCapitalize="characters" autoCorrect={false} maxLength={40} />
      <Choices label={t("vehicle.kind")} options={VEHICLE_KINDS.map((k) => ({ value: k, label: t(`vehicle.kinds.${k}`) }))} value={kind} onChange={setKind} />
      <Choices label={t("vehicle.fuel")} options={FUELS.map((f) => ({ value: f, label: t(`vehicle.fuels.${f}`) }))} value={fuel} onChange={setFuel} />
      <Field label={t("vehicle.make")} value={make} onChangeText={setMake} maxLength={40} />
      <Field label={t("vehicle.model")} value={model} onChangeText={setModel} maxLength={60} />
      <Field label={t("common.notes")} value={notes} onChangeText={setNotes} maxLength={500} multiline />
      {error ? <Note tone="danger">{error}</Note> : null}
      <Button title={t("common.save")} onPress={save} busy={busy} />
    </Screen>
  );
}

function ChangeOwner({ v, onDone }: { v: Vehicle; onDone: () => void }) {
  const { t } = useTranslation();
  const [phone, setPhone] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function save() {
    const p = nepalMobileSchema.safeParse(phone);
    if (!p.success) return setError(t("errors.phone.invalid"));
    if (!name.trim()) return setError(t("errors.customer_name.required"));
    setBusy(true);
    try {
      await changeOwner(v.id, p.data, name.trim());
      onDone();
    } catch (e) {
      setError(t(errorKey(e)));
      setBusy(false);
    }
  }

  return (
    <Screen title={t("vehicle.changeOwner")} onBack={onDone}>
      <Field label={t("customer.phone")} value={phone} onChangeText={setPhone} keyboardType="phone-pad" maxLength={16} />
      <Field label={t("customer.name")} value={name} onChangeText={setName} maxLength={80} />
      {error ? <Note tone="danger">{error}</Note> : null}
      <Button title={t("common.save")} onPress={save} busy={busy} />
    </Screen>
  );
}
