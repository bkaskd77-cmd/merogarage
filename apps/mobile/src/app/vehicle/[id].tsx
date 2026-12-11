import {
  addDays,
  adToBs,
  can,
  chassisKey,
  customDateOk,
  customReminderSchema,
  formatBs,
  formatNpr,
  hasDriveBattery,
  nepalToday,
  vehicleDateGetsReminder,
  vehicleDateKey,
  vehicleDateOk,
  type VehicleDateKind,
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
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, Alert, Linking } from "react-native";
import { listVehicleBattery, type BatteryReading } from "../../lib/battery";
import { errorKey } from "../../lib/errors";
import { useOnlineAgain } from "../../lib/net";
import { bsDate, nationalPhone, plateText, relTime, uiLang, vehicleLine } from "../../lib/format";
import { listVehicleJobs, type VehicleJobRow } from "../../lib/jobs";
import {
  addCustomReminder,
  getVehicleConsent,
  listVehicleReminders,
  markReminder,
  setServiceReminder,
  setVehicleDate,
  type VehicleReminder,
} from "../../lib/reminders";
import { archiveVehicle, changeOwner, getVehicle, updateVehicle, type Vehicle } from "../../lib/vehicles";
import { useGarage } from "../../state/session";
import { SharedHistory } from "../../screens/SharedHistory";
import { BsDatePicker } from "../../ui/BsDatePicker";
import { Button, Card, CardHeader, Choices, Field, IconButton, LineRow, Note, Screen } from "../../ui/kit";

type Mode = "view" | "edit" | "owner" | VehicleDateKind | "custom";

export default function VehiclePage() {
  const { t, i18n } = useTranslation();
  const lang = uiLang(i18n.language);
  const { id, notice, then } = useLocalSearchParams<{ id: string; notice?: string; then?: string }>();
  const garage = useGarage();
  const online = useOnlineAgain();
  const [v, setV] = useState<(Vehicle & { pending?: boolean }) | null | undefined>(undefined);
  const [mode, setMode] = useState<Mode>("view");
  const [error, setError] = useState<string | null>(null);
  const [jobs, setJobs] = useState<VehicleJobRow[]>([]);
  const [rems, setRems] = useState<VehicleReminder[]>([]);
  const [consent, setConsent] = useState<boolean | null>(null);
  const [pickService, setPickService] = useState(false);
  const [battery, setBattery] = useState<BatteryReading[]>([]);
  const wentOn = useRef(false);

  // Came from "New job" → "New vehicle": once saved, go straight on to the job for this vehicle.
  useEffect(() => {
    if (then !== "job" || wentOn.current || !v?.customer) return;
    wentOn.current = true;
    router.replace({
      pathname: "/job/new",
      params: { assetId: v.id, customerId: v.customer.id, plateKey: v.identifier_key, customerName: v.customer.name, fuel: v.attributes.fuel ?? "" },
    });
  }, [then, v]);

  const reload = useCallback(async () => {
    try {
      // History, reminders and consent are extras: offline the page still opens without them.
      const [vehicle, history, reminders] = await Promise.all([
        getVehicle(id),
        listVehicleJobs(id).catch(() => []),
        listVehicleReminders(id).catch(() => []),
      ]);
      setJobs(history);
      setRems(reminders);
      setBattery(hasDriveBattery(vehicle?.attributes.fuel) ? await listVehicleBattery(id).catch(() => []) : []);
      setConsent(vehicle?.customer ? await getVehicleConsent(vehicle.customer.id).catch(() => null) : null);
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
    }, [reload, online]),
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
  if (mode === "bluebook" || mode === "insurance") return <EditVehicleDate v={v} kind={mode} onDone={done} />;
  if (mode === "custom" && garage) return <AddCustomReminder v={v} orgId={garage.orgId} onDone={done} />;

  const canArchive = !!garage && can(garage.role, "customer.archive");
  const num = (n: number) => (lang === "ne" ? toNepaliDigits(String(n)) : String(n));
  const service = rems.find((r) => r.kind === "service");
  const customs = rems.filter((r) => r.kind === "custom");
  const dateText = (iso: string | null | undefined) => {
    const bs = iso ? adToBs(iso) : null;
    return bs ? formatBs(bs, lang) : t("reminders.notSet");
  };
  const removeCustom = (r: VehicleReminder) =>
    Alert.alert(t("reminders.removeCustom"), r.note ?? "", [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("common.yes"),
        style: "destructive",
        onPress: () => {
          markReminder(r.id, "skip")
            .then(() => setRems((list) => list.filter((x) => x.id !== r.id)))
            .catch((e) => setError(t(errorKey(e))));
        },
      },
    ]);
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
      {v.pending ? <Note tone="warn">{t("sync.vehicleWaiting")}</Note> : null}
      {!isRecognizedPlate(v.identifier_key) ? <Note tone="warn">{t("vehicle.checkPlate")}</Note> : null}
      {error ? <Note tone="danger">{error}</Note> : null}
      {v.customer ? (
        <Button
          title={t("job.newJob")}
          onPress={() =>
            router.push({
              pathname: "/job/new",
              params: { assetId: v.id, customerId: v.customer!.id, plateKey: v.identifier_key, customerName: v.customer!.name, fuel: v.attributes.fuel ?? "" },
            })
          }
        />
      ) : null}
      {v.customer ? (
        <Card>
          <CardHeader title={t("vehicle.owner")} action={v.pending ? undefined : { label: t("vehicle.changeOwnerShort"), onPress: () => setMode("owner") }} />
          <LineRow
            title={v.customer.name}
            subtitle={nationalPhone(v.customer.phone)}
            amount="›"
            onPress={v.pending ? undefined : () => router.push({ pathname: "/customer/[id]", params: { id: v.customer!.id } })}
          />
        </Card>
      ) : null}
      {v.pending ? null : (
      <Card>
        <CardHeader title={t("reminders.cardTitle")} action={{ label: t("reminders.addCustom"), onPress: () => setMode("custom") }} />
        <LineRow
          title={t("reminders.nextService")}
          subtitle={serviceBs ? formatBs(serviceBs, lang) : t("reminders.notSet")}
          amount={t("reminders.change")}
          onPress={() => setPickService(!pickService)}
        />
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
        <LineRow title={t("reminders.bluebookDate")} subtitle={dateText(v.attributes.bluebook_expiry)} amount="›" onPress={() => setMode("bluebook")} />
        <LineRow title={t("reminders.insuranceDate")} subtitle={dateText(v.attributes.insurance_expiry)} amount="›" onPress={() => setMode("insurance")} />
        {customs.map((r) => (
          <LineRow key={r.id} title={r.note ?? t("reminders.kinds.custom")} subtitle={dateText(r.remind_on)} amount="✕" onPress={() => removeCustom(r)} />
        ))}
        {consent === false ? <Note tone="warn">{t("reminders.noConsent")}</Note> : null}
      </Card>
      )}
      <Card>
        <CardHeader title={t("vehicle.title")} action={v.pending ? undefined : { label: t("common.edit"), onPress: () => setMode("edit") }} />
        <Note>{[vehicleLine(v.attributes, t), v.attributes.fuel ? t(`vehicle.fuels.${v.attributes.fuel}`) : ""].filter(Boolean).join(" · ") || "—"}</Note>
        {v.attributes.chassis_no ? <Note>{`${t("vehicle.chassisShort")}: ${v.attributes.chassis_no}`}</Note> : null}
        {v.notes ? <Note>{v.notes}</Note> : null}
      </Card>
      {hasDriveBattery(v.attributes.fuel) && !v.pending ? (
        <Card>
          <CardHeader title={t("battery.title")} />
          {battery.length === 0 ? <Note>{t("battery.none")}</Note> : null}
          {battery.map((b) => (
            <LineRow
              key={b.id}
              title={`${num(b.soh_pct)}%`}
              subtitle={[t(`battery.methods.${b.method}`), bsDate(b.read_at, lang)].join(" · ")}
              amount="›"
              onPress={() => router.push({ pathname: "/job/[id]", params: { id: b.job_id } })}
            />
          ))}
        </Card>
      ) : null}
      <Card>
        <CardHeader title={t("vehicle.history")} />
        {jobs.length === 0 ? <Note>{t("vehicle.noJobs")}</Note> : null}
        {jobs.map((j) => (
          <LineRow
            key={j.id}
            title={`#${j.number} · ${j.complaint}`}
            subtitle={[t(`job.statuses.${j.status}`), relTime(j.created_at, t, lang), j.odometer_km != null ? t("vehicle.km", { n: num(j.odometer_km) }) : ""]
              .filter(Boolean)
              .join(" · ")}
            amount={j.total_paisa > 0 ? formatNpr(j.total_paisa, lang) : "›"}
            onPress={() => router.push({ pathname: "/job/[id]", params: { id: j.id } })}
          />
        ))}
      </Card>
      {garage && !v.pending ? <SharedHistory orgId={garage.orgId} assetId={v.id} /> : null}
      {canArchive && !v.pending ? <Button variant="link" title={t("vehicle.archive")} onPress={archive} /> : null}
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
  const [chassis, setChassis] = useState(v.attributes.chassis_no ?? "");
  const [notes, setNotes] = useState(v.notes ?? "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function save() {
    const p = plateSchema.safeParse(plate);
    const a = vehicleAttributesSchema.safeParse({ kind, fuel, make: make.trim() || undefined, model: model.trim() || undefined });
    if (!p.success) return setError(t("errors.plate.invalid"));
    if (!a.success) return setError(t("errors.vehicle.invalid"));
    const chassisNo = chassis.trim() ? chassisKey(chassis) : null;
    if (chassis.trim() && !chassisNo) return setError(t("errors.vehicle.chassis"));
    setBusy(true);
    try {
      // Empty removes the chassis number (null); the dates are kept by the database.
      await updateVehicle(v.id, { identifier_raw: p.data.raw, attributes: { ...a.data, chassis_no: chassisNo }, notes: notes.trim() || null });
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
      <Field label={t("vehicle.chassis")} value={chassis} onChangeText={setChassis} autoCapitalize="characters" autoCorrect={false} maxLength={30} />
      <Note>{t("vehicle.chassisHelp")}</Note>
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

/** Bluebook renewal or insurance end date (BS picker). The reminder comes 7 days before. */
function EditVehicleDate({ v, kind, onDone }: { v: Vehicle; kind: VehicleDateKind; onDone: () => void }) {
  const { t, i18n } = useTranslation();
  const lang = uiLang(i18n.language);
  const current = v.attributes[vehicleDateKey(kind)] ?? null;
  const [date, setDate] = useState<string>(current ?? nepalToday());
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const save = async (value: string | null) => {
    if (value && !vehicleDateOk(value)) {
      setError(t("errors.due_invalid"));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await setVehicleDate(v.id, kind, value);
      onDone();
    } catch (e) {
      setError(t(errorKey(e)));
      setBusy(false);
    }
  };

  return (
    <Screen title={t(kind === "bluebook" ? "reminders.bluebookDate" : "reminders.insuranceDate")} subtitle={plateText(v.identifier_key, lang)} onBack={onDone}>
      <Card>
        <BsDatePicker value={date} onChange={setDate} lang={lang} />
      </Card>
      <Note tone={vehicleDateGetsReminder(date) ? "muted" : "warn"}>{t(vehicleDateGetsReminder(date) ? "reminders.dateLead" : "reminders.datePast")}</Note>
      {error ? <Note tone="danger">{error}</Note> : null}
      <Button title={t("common.save")} onPress={() => void save(date)} busy={busy} />
      {current ? <Button variant="link" title={t("reminders.removeDate")} onPress={() => void save(null)} /> : null}
    </Screen>
  );
}

/** A reminder the garage writes itself ("check brakes again"), with a BS date. */
function AddCustomReminder({ v, orgId, onDone }: { v: Vehicle; orgId: string; onDone: () => void }) {
  const { t, i18n } = useTranslation();
  const lang = uiLang(i18n.language);
  const [note, setNote] = useState("");
  const [date, setDate] = useState<string>(addDays(nepalToday(), 30));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    const p = customReminderSchema.safeParse({ note, dueOn: date });
    if (!p.success) {
      setError(t(`errors.${p.error.issues[0]?.message ?? "generic"}`));
      return;
    }
    if (!customDateOk(p.data.dueOn)) {
      setError(t("errors.due_invalid"));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await addCustomReminder(orgId, v.id, p.data.dueOn, p.data.note);
      onDone();
    } catch (e) {
      setError(t(errorKey(e)));
      setBusy(false);
    }
  };

  return (
    <Screen title={t("reminders.customTitle")} subtitle={plateText(v.identifier_key, lang)} onBack={onDone}>
      <Field label={t("reminders.customNote")} placeholder={t("reminders.customPlaceholder")} value={note} onChangeText={setNote} maxLength={120} />
      <Card>
        <BsDatePicker value={date} onChange={setDate} lang={lang} />
      </Card>
      {error ? <Note tone="danger">{error}</Note> : null}
      <Button title={t("common.save")} onPress={() => void save()} busy={busy} />
    </Screen>
  );
}
