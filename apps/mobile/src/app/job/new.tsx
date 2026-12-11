import { BATTERY_METHODS, batteryReadingSchema, COMPLAINT_CHIPS, hasDriveBattery, newJobSchema, type BatteryMethod, type VehicleAttributes } from "@garage/core";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { errorKey } from "../../lib/errors";
import { eveningIso, nationalPhone, plateText, uiLang, vehicleLine } from "../../lib/format";
import { createJobAnywhere, listStaff, type Staff } from "../../lib/jobs";
import { searchVehicles, type VehicleRow } from "../../lib/vehicles";
import { useGarage } from "../../state/session";
import { Button, Card, CardHeader, Choices, Field, Item, MultiChoices, Note, Screen } from "../../ui/kit";

type Chip = (typeof COMPLAINT_CHIPS)[number];
type Promise_ = "none" | "today" | "tomorrow";
type Picked = { assetId: string; customerId: string; plateKey: string; customerName: string; customerPhone?: string; attributes?: Partial<VehicleAttributes> };

export default function NewJob() {
  const { t, i18n } = useTranslation();
  const lang = uiLang(i18n.language);
  const garage = useGarage();
  const params = useLocalSearchParams<{ assetId?: string; customerId?: string; plateKey?: string; customerName?: string; fuel?: string }>();
  const [picked, setPicked] = useState<Picked | null>(
    params.assetId && params.customerId
      ? { assetId: params.assetId, customerId: params.customerId, plateKey: params.plateKey ?? "", customerName: params.customerName ?? "" }
      : null,
  );
  const [chips, setChips] = useState<Chip[]>([]);
  const [more, setMore] = useState("");
  const [odometer, setOdometer] = useState("");
  const [soh, setSoh] = useState("");
  const [sohMethod, setSohMethod] = useState<BatteryMethod>("vehicle_display");
  const [promised, setPromised] = useState<Promise_>("none");
  const [mechanic, setMechanic] = useState<string>("none");
  const [staff, setStaff] = useState<Staff[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (garage) listStaff(garage.orgId).then(setStaff).catch(() => setStaff([]));
  }, [garage]);

  if (!garage) return null;
  if (!picked) return <PickVehicle orgId={garage.orgId} onPick={setPicked} />;
  const askBattery = hasDriveBattery(picked.attributes?.fuel ?? params.fuel);

  async function save() {
    if (!garage || !picked) return;
    const complaint = [...chips.map((c) => t(`job.complaints.${c}`)), more.trim()].filter(Boolean).join(", ");
    const parsed = newJobSchema.safeParse({
      assetId: picked.assetId,
      customerId: picked.customerId,
      complaint,
      odometerKm: odometer,
      promisedAt: promised === "none" ? undefined : eveningIso(promised === "today" ? 0 : 1),
      assignedTo: mechanic === "none" ? undefined : mechanic,
    });
    if (!parsed.success) {
      setError(t(`errors.${parsed.error.issues[0]?.message ?? "generic"}`));
      return;
    }
    // Battery health is optional: only checked when something was written.
    const battery = askBattery && soh.trim() ? batteryReadingSchema.safeParse({ sohPct: soh, method: sohMethod }) : null;
    if (battery && !battery.success) {
      setError(t(`errors.${battery.error.issues[0]?.message ?? "generic"}`));
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const id = await createJobAnywhere(garage.orgId, parsed.data, {
        plateKey: picked.plateKey,
        attributes: picked.attributes,
        customerName: picked.customerName,
        customerPhone: picked.customerPhone,
      }, battery?.success ? { sohPct: battery.data.sohPct, method: battery.data.method } : undefined);
      router.replace({ pathname: "/job/[id]", params: { id } });
    } catch (e) {
      setError(t(errorKey(e)));
      setBusy(false);
    }
  }

  return (
    <Screen title={t("job.newTitle")} onBack={params.assetId ? undefined : () => setPicked(null)}>
      <Item
        title={plateText(picked.plateKey, lang)}
        subtitle={picked.customerName}
        pill={params.assetId ? undefined : { label: t("job.changeVehicle"), tone: "muted" }}
        onPress={params.assetId ? undefined : () => setPicked(null)}
      />
      <Card>
        <CardHeader title={t("job.complaint")} />
        <MultiChoices
          label={t("job.complaintPick")}
          options={COMPLAINT_CHIPS.map((c) => ({ value: c, label: t(`job.complaints.${c}`) }))}
          values={chips}
          onToggle={(c) => setChips((cur) => (cur.includes(c) ? cur.filter((x) => x !== c) : [...cur, c]))}
        />
        <Field label={t("job.complaintMore")} value={more} onChangeText={setMore} maxLength={300} multiline />
      </Card>
      <Card>
        <CardHeader title={t("job.details")} />
        <Field label={t("job.odometer")} value={odometer} onChangeText={setOdometer} keyboardType="number-pad" maxLength={7} />
        {askBattery ? (
          <>
            <Field label={t("battery.sohOptional")} value={soh} onChangeText={setSoh} keyboardType="number-pad" maxLength={5} />
            {soh.trim() ? (
              <Choices
                label={t("battery.method")}
                options={BATTERY_METHODS.map((m) => ({ value: m, label: t(`battery.methods.${m}`) }))}
                value={sohMethod}
                onChange={setSohMethod}
              />
            ) : null}
          </>
        ) : null}
        <Choices
          label={t("job.promised")}
          options={(["none", "today", "tomorrow"] as const).map((p) => ({ value: p, label: t(`job.promisedOptions.${p}`) }))}
          value={promised}
          onChange={setPromised}
        />
        {staff.length > 1 ? (
          <Choices
            label={t("job.mechanic")}
            options={[
              { value: "none", label: t("job.nobody") },
              ...staff.map((s) => ({ value: s.user_id, label: s.display_name || t(`roles.${s.role}`) })),
            ]}
            value={mechanic}
            onChange={setMechanic}
          />
        ) : null}
      </Card>
      {error ? <Note tone="danger">{error}</Note> : null}
      <Button title={t("job.open")} onPress={save} busy={busy} />
    </Screen>
  );
}

/** Find the vehicle by plate, phone or name; "+ New vehicle" if it's not saved yet. */
function PickVehicle({ orgId, onPick }: { orgId: string; onPick: (p: Picked) => void }) {
  const { t, i18n } = useTranslation();
  const lang = uiLang(i18n.language);
  const [q, setQ] = useState("");
  const [rows, setRows] = useState<VehicleRow[]>([]);
  const reqId = useRef(0);

  useEffect(() => {
    const h = setTimeout(() => {
      const id = ++reqId.current;
      searchVehicles(orgId, q.trim(), 0)
        .then((r) => id === reqId.current && setRows(r))
        .catch(() => id === reqId.current && setRows([]));
    }, 300);
    return () => clearTimeout(h);
  }, [q, orgId]);

  return (
    <Screen title={t("job.pickVehicle")}>
      <Field label={t("home.search")} value={q} onChangeText={setQ} autoCorrect={false} autoCapitalize="characters" maxLength={60} autoFocus />
      {rows.map((r) => (
        <Item
          key={r.asset_id}
          title={plateText(r.identifier_key, lang)}
          subtitle={[vehicleLine(r.attributes, t), `${r.customer_name} · ${nationalPhone(r.customer_phone)}`].filter(Boolean).join("\n")}
          onPress={() =>
            onPick({
              assetId: r.asset_id,
              customerId: r.customer_id,
              plateKey: r.identifier_key,
              customerName: r.customer_name,
              customerPhone: r.customer_phone,
              attributes: r.attributes,
            })
          }
        />
      ))}
      {q.trim() !== "" && rows.length === 0 ? <Note>{t("home.noResults")}</Note> : null}
      <Button variant="outline" title={t("home.newVehicle")} onPress={() => router.push({ pathname: "/vehicle/new", params: { then: "job" } })} />
    </Screen>
  );
}
