import {
  addVehicleSchema,
  COMMON_MAKES,
  FUELS,
  guessVehicleKind,
  isRecognizedPlate,
  parseNepalMobile,
  plateKey,
  VEHICLE_KINDS,
  type Fuel,
  type VehicleKind,
} from "@garage/core";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { errorKey } from "../../lib/errors";
import { plateText, uiLang } from "../../lib/format";
import { addVehicleAnywhere, findCustomerByPhone } from "../../lib/vehicles";
import { useGarage } from "../../state/session";
import { Button, Card, CardHeader, Check, Choices, Field, Note, Pill, Screen } from "../../ui/kit";

const OTHER = "__other";
type Errors = Partial<Record<"plate" | "name" | "phone" | "vehicle" | "form", string>>;

export default function NewVehicle() {
  const { t, i18n } = useTranslation();
  const { then } = useLocalSearchParams<{ then?: string }>();
  const lang = uiLang(i18n.language);
  const garage = useGarage();
  const [plate, setPlate] = useState("");
  const [kind, setKind] = useState<VehicleKind>("two_wheeler");
  const [kindTouched, setKindTouched] = useState(false);
  const [fuel, setFuel] = useState<Fuel>("petrol");
  const [make, setMake] = useState<string | undefined>(undefined);
  const [makeOther, setMakeOther] = useState("");
  const [model, setModel] = useState("");
  const [phone, setPhone] = useState("");
  const [name, setName] = useState("");
  const [existing, setExisting] = useState<{ name: string } | null>(null);
  const [consent, setConsent] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);

  const key = plateKey(plate);

  function onPlate(v: string) {
    setPlate(v);
    const k = plateKey(v);
    const guess = k ? guessVehicleKind(k) : null;
    if (!kindTouched && guess) setKind(guess);
  }

  // When the phone is complete, look for an existing customer of this garage.
  useEffect(() => {
    const p = parseNepalMobile(phone);
    if (!garage || !p.ok) {
      setExisting(null);
      return;
    }
    let live = true;
    findCustomerByPhone(garage.orgId, p.e164)
      .then((c) => {
        if (!live) return;
        setExisting(c ? { name: c.name } : null);
        if (c) setName((n) => n || c.name);
      })
      .catch(() => live && setExisting(null));
    return () => {
      live = false;
    };
  }, [phone, garage]);

  async function save() {
    if (!garage) return;
    const parsed = addVehicleSchema.safeParse({
      plate,
      vehicle: {
        kind,
        fuel,
        make: (make === OTHER ? makeOther.trim() : make) || undefined,
        model: model.trim() || undefined,
      },
      customer: { name, phone },
      reminderConsent: consent,
    });
    if (!parsed.success) {
      const next: Errors = {};
      for (const issue of parsed.error.issues) {
        const [top, sub] = issue.path;
        if (top === "plate") next.plate = t("errors.plate.invalid");
        else if (top === "vehicle") next.vehicle = t("errors.vehicle.invalid");
        else if (top === "customer" && sub === "name") next.name = t(`errors.${issue.message}`);
        else if (top === "customer" && sub === "phone")
          next.phone = t(issue.message === "phone.required" ? "errors.phone.required" : "errors.phone.invalid");
      }
      setErrors(next);
      return;
    }
    setErrors({});
    setBusy(true);
    try {
      const r = await addVehicleAnywhere(garage.orgId, parsed.data);
      // Opened from "New job": go on to the job for this vehicle (an existing vehicle shows its note first).
      const next = then === "job" && !r.existed ? { then: "job" } : {};
      router.replace({ pathname: "/vehicle/[id]", params: { id: r.assetId, notice: r.existed ? "exists" : "", ...next } });
    } catch (e) {
      setErrors({ form: t(errorKey(e)) });
      setBusy(false);
    }
  }

  return (
    <Screen title={t("vehicle.newTitle")}>
      <Card>
        <CardHeader title={t("vehicle.title")} />
        <Field
          label={t("vehicle.plate")}
          placeholder={t("vehicle.platePlaceholder")}
          value={plate}
          onChangeText={onPlate}
          autoCapitalize="characters"
          autoCorrect={false}
          maxLength={40}
          error={errors.plate}
        />
        {key ? <Pill label={plateText(key, lang)} tone={isRecognizedPlate(key) ? "ok" : "warn"} /> : null}
        {key && !isRecognizedPlate(key) ? <Note tone="warn">{t("vehicle.checkPlate")}</Note> : null}
        <Choices
          label={t("vehicle.kind")}
          options={VEHICLE_KINDS.map((k) => ({ value: k, label: t(`vehicle.kinds.${k}`) }))}
          value={kind}
          onChange={(k) => {
            setKind(k);
            setKindTouched(true);
          }}
        />
        <Choices label={t("vehicle.fuel")} options={FUELS.map((f) => ({ value: f, label: t(`vehicle.fuels.${f}`) }))} value={fuel} onChange={setFuel} />
        <Choices
          label={t("vehicle.make")}
          options={[...COMMON_MAKES.map((m) => ({ value: m as string, label: m as string })), { value: OTHER, label: t("vehicle.otherMake") }]}
          value={make}
          onChange={setMake}
        />
        {make === OTHER ? <Field label={t("vehicle.makeOther")} value={makeOther} onChangeText={setMakeOther} maxLength={40} /> : null}
        <Field label={t("vehicle.model")} value={model} onChangeText={setModel} maxLength={60} error={errors.vehicle} />
      </Card>
      <Card>
        <CardHeader title={t("customer.title")} />
        <Field label={t("customer.phone")} value={phone} onChangeText={setPhone} keyboardType="phone-pad" maxLength={16} error={errors.phone} />
        {existing ? <Note tone="ok">{t("customer.existing", { name: existing.name })}</Note> : null}
        <Field label={t("customer.name")} value={name} onChangeText={setName} maxLength={80} error={errors.name} />
        <Check label={t("customer.consent")} value={consent} onChange={setConsent} />
      </Card>
      {errors.form ? <Note tone="danger">{errors.form}</Note> : null}
      <Button title={t("common.save")} onPress={save} busy={busy} />
    </Screen>
  );
}
