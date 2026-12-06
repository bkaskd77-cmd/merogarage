import { plateSchema } from "@garage/core";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { errorKey } from "../../lib/errors";
import { relTime, uiLang, vehicleLine } from "../../lib/format";
import { useOnlineAgain } from "../../lib/net";
import { claimVehicle, myVehicles, type MyVehicle } from "../../lib/owner";
import { OWNER_MODE_KEY, useSession } from "../../state/session";
import { Button, Card, CardHeader, Field, Item, Note, Screen } from "../../ui/kit";

/** Vehicle owner (Foundations Part 4): my vehicles, add one by plate, my consents. */
export default function OwnerHome() {
  const { t, i18n } = useTranslation();
  const lang = uiLang(i18n.language);
  const { memberships, signOut, session } = useSession();
  const online = useOnlineAgain();
  const [vehicles, setVehicles] = useState<MyVehicle[] | null>(null);
  const [plate, setPlate] = useState("");
  const [note, setNote] = useState<{ tone: "ok" | "warn" | "danger"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const reload = useCallback(async () => {
    try {
      setVehicles(await myVehicles());
    } catch (e) {
      setVehicles((v) => v ?? []);
      setNote({ tone: "danger", text: t(errorKey(e)) });
    }
  }, [t]);
  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload, online]),
  );

  const add = async () => {
    if (!plateSchema.safeParse(plate).success) return setNote({ tone: "danger", text: t("errors.plate.invalid") });
    setBusy(true);
    setNote(null);
    try {
      const r = await claimVehicle(plate.trim());
      const phone = (session?.user.phone ?? "").replace(/^977/, "");
      setNote(
        r === "claimed"
          ? { tone: "ok", text: t("owner.added") }
          : r === "already"
            ? { tone: "ok", text: t("owner.already") }
            : r === "too_many"
              ? { tone: "danger", text: t("owner.tooMany") }
              : { tone: "warn", text: t("owner.noMatch", { phone }) },
      );
      if (r === "claimed") setPlate("");
      await reload();
    } catch (e) {
      setNote({ tone: "danger", text: t(errorKey(e)) });
    } finally {
      setBusy(false);
    }
  };

  const toBusiness = async () => {
    await AsyncStorage.removeItem(OWNER_MODE_KEY);
    router.replace("/create-garage");
  };

  return (
    <Screen title={t("owner.title")} back={memberships.length > 0}>
      <Card>
        <CardHeader title={t("owner.addTitle")} />
        <Note>{t("owner.addHelp")}</Note>
        <Field label={t("vehicle.plate")} value={plate} onChangeText={setPlate} autoCapitalize="characters" autoCorrect={false} maxLength={40} />
        <Button title={t("owner.add")} onPress={() => void add()} busy={busy} />
        {note ? <Note tone={note.tone}>{note.text}</Note> : null}
      </Card>

      {vehicles && vehicles.length === 0 ? <Note>{t("owner.none")}</Note> : null}
      {(vehicles ?? []).map((v) => (
        <Item
          key={v.global_vehicle_id}
          title={v.plate}
          subtitle={[vehicleLine(v.attributes, t), t("owner.garages", { n: v.garages }), v.last_job_at ? relTime(v.last_job_at, t, lang) : ""]
            .filter(Boolean)
            .join(" · ")}
          onPress={() => router.push({ pathname: "/owner/[id]", params: { id: v.global_vehicle_id } })}
        />
      ))}

      <Button variant="outline" title={t("owner.consentsTitle")} onPress={() => router.push("/owner/consents")} />
      {memberships.length === 0 ? <Button variant="link" title={t("owner.runBusiness")} onPress={() => void toBusiness()} /> : null}
      {memberships.length === 0 ? <Button variant="link" title={t("common.signOut")} onPress={() => void signOut()} /> : null}
    </Screen>
  );
}
