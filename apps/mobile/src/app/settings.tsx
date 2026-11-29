import { router } from "expo-router";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { errorKey } from "../lib/errors";
import { getMechanicsTakePayments, setMechanicsTakePayments } from "../lib/payments";
import { useGarage } from "../state/session";
import { Button, Check, Note, Screen } from "../ui/kit";

/** Garage settings (owner only; the database refuses changes from anyone else). */
export default function Settings() {
  const { t } = useTranslation();
  const garage = useGarage();
  const [mechanicsPay, setMechanicsPay] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (garage) getMechanicsTakePayments(garage.orgId).then(setMechanicsPay).catch((e) => setError(t(errorKey(e))));
  }, [garage, t]);

  if (!garage || garage.role !== "owner") {
    return (
      <Screen title={t("settings.title")}>
        <Note tone="danger">{t("errors.forbidden")}</Note>
        <Button variant="link" title={t("common.cancel")} onPress={() => router.back()} />
      </Screen>
    );
  }

  const toggle = async (value: boolean) => {
    setError(null);
    try {
      await setMechanicsTakePayments(garage.orgId, value);
      setMechanicsPay(await getMechanicsTakePayments(garage.orgId));
    } catch (e) {
      setError(t(errorKey(e)));
    }
  };

  return (
    <Screen title={t("settings.title")}>
      {mechanicsPay !== null ? <Check label={t("settings.mechanicsPay")} value={mechanicsPay} onChange={(v) => void toggle(v)} /> : null}
      <Note>{t("settings.mechanicsPayNote")}</Note>
      {error ? <Note tone="danger">{error}</Note> : null}
      <Button variant="link" title={t("common.cancel")} onPress={() => router.back()} />
    </Screen>
  );
}
