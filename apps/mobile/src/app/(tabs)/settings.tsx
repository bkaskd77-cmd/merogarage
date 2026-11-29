import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { setLanguage } from "../../i18n";
import { errorKey } from "../../lib/errors";
import { uiLang } from "../../lib/format";
import { getMechanicsTakePayments, setMechanicsTakePayments } from "../../lib/payments";
import { useGarage, useSession } from "../../state/session";
import { Button, Card, Check, Heading, Note, Pill, Screen } from "../../ui/kit";

/** Settings tab: garage and role, owner-only garage settings, language, sign out. */
export default function Settings() {
  const { t, i18n } = useTranslation();
  const lang = uiLang(i18n.language);
  const garage = useGarage();
  const { signOut } = useSession();
  const [mechanicsPay, setMechanicsPay] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);
  const isOwner = garage?.role === "owner";

  useEffect(() => {
    if (garage && isOwner) getMechanicsTakePayments(garage.orgId).then(setMechanicsPay).catch((e) => setError(t(errorKey(e))));
  }, [garage, isOwner, t]);

  const toggle = async (value: boolean) => {
    if (!garage) return;
    setError(null);
    try {
      await setMechanicsTakePayments(garage.orgId, value);
      setMechanicsPay(await getMechanicsTakePayments(garage.orgId));
    } catch (e) {
      setError(t(errorKey(e)));
    }
  };

  return (
    <Screen title={t("tabs.settings")} back={false}>
      {garage ? (
        <Card>
          <Heading>{garage.orgName}</Heading>
          <Pill label={t(`roles.${garage.role}`)} tone="ok" />
        </Card>
      ) : null}

      {isOwner ? (
        <Card>
          <Heading>{t("settings.title")}</Heading>
          {mechanicsPay !== null ? <Check label={t("settings.mechanicsPay")} value={mechanicsPay} onChange={(v) => void toggle(v)} /> : null}
          <Note>{t("settings.mechanicsPayNote")}</Note>
          {error ? <Note tone="danger">{error}</Note> : null}
        </Card>
      ) : null}

      <Card>
        <Heading>{t("common.language")}</Heading>
        <Button variant="outline" title={lang === "ne" ? "English" : "नेपाली"} onPress={() => setLanguage(lang === "ne" ? "en" : "ne")} />
      </Card>

      <Button variant="link" title={t("common.signOut")} onPress={signOut} />
    </Screen>
  );
}
