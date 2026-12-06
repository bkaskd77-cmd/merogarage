import { createGarageSchema } from "@garage/core";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { router } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { errorKey } from "../lib/errors";
import { supabase } from "../lib/supabase";
import { OWNER_MODE_KEY, useSession } from "../state/session";
import { BrandHeader, Button, Card, Field, Note, Screen } from "../ui/kit";

type Errors = Partial<Record<"name" | "phone" | "ward" | "form", string>>;

export default function CreateGarage() {
  const { t } = useTranslation();
  const { session, refresh } = useSession();
  const ownPhone = session?.user.phone ? session.user.phone.replace(/^\+?977/, "") : "";
  const [name, setName] = useState("");
  const [phone, setPhone] = useState(ownPhone);
  const [municipality, setMunicipality] = useState("");
  const [ward, setWard] = useState("");
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);

  async function create() {
    const parsed = createGarageSchema.safeParse({
      name,
      phone,
      municipality: municipality.trim() || undefined,
      ward: ward.trim() || undefined,
    });
    if (!parsed.success) {
      const next: Errors = {};
      for (const issue of parsed.error.issues) {
        const field = issue.path[0];
        if (field === "name") next.name = t("errors.name.invalid");
        if (field === "phone") next.phone = t(issue.message === "phone.required" ? "errors.phone.required" : "errors.phone.invalid");
        if (field === "ward") next.ward = t("errors.ward.invalid");
      }
      setErrors(next);
      return;
    }
    setErrors({});
    setBusy(true);
    const d = parsed.data;
    const { error } = await supabase.rpc("create_garage", {
      p_name: d.name,
      p_phone: d.phone,
      p_municipality: d.municipality ?? null,
      p_ward: d.ward ?? null,
    });
    if (error) {
      setBusy(false);
      setErrors({ form: t(errorKey(error)) });
      return;
    }
    await refresh().catch(() => undefined);
    setBusy(false);
    router.replace("/");
  }

  return (
    <Screen back={false}>
      <BrandHeader name={t("garage.createTitle")} tagline={t("garage.createIntro")} />
      <Card>
        <Field label={t("garage.name")} value={name} onChangeText={setName} maxLength={80} error={errors.name} />
        <Field label={t("garage.phone")} value={phone} onChangeText={setPhone} keyboardType="phone-pad" maxLength={16} error={errors.phone} />
        <Field label={t("garage.municipality")} value={municipality} onChangeText={setMunicipality} maxLength={60} />
        <Field label={t("garage.ward")} value={ward} onChangeText={setWard} keyboardType="number-pad" maxLength={2} error={errors.ward} />
      </Card>
      {errors.form ? <Note tone="danger">{errors.form}</Note> : null}
      <Button title={t("garage.create")} onPress={create} busy={busy} />
      <Button
        variant="outline"
        title={t("owner.ownerChoice")}
        onPress={() => void AsyncStorage.setItem(OWNER_MODE_KEY, "1").then(() => router.replace("/owner/home"))}
      />
    </Screen>
  );
}
