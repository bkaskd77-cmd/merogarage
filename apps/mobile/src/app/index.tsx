import { Redirect, router } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, View } from "react-native";
import { setLanguage } from "../i18n";
import { uiLang } from "../lib/format";
import { isConfigured } from "../lib/supabase";
import { JobsTab } from "../screens/JobsTab";
import { VehiclesTab } from "../screens/VehiclesTab";
import { useSession, type Membership } from "../state/session";
import { Button, Note, Screen, Tabs } from "../ui/kit";

export default function Home() {
  const { t } = useTranslation();
  const { loading, session, memberships } = useSession();

  if (!isConfigured) {
    return (
      <Screen title={t("app.name")}>
        <Note tone="danger">{t("errors.notConfigured")}</Note>
      </Screen>
    );
  }
  if (loading) {
    return (
      <View style={{ flex: 1, justifyContent: "center" }}>
        <ActivityIndicator size="large" />
      </View>
    );
  }
  if (!session) return <Redirect href="/login" />;
  const current = memberships[0];
  if (!current) return <Redirect href="/create-garage" />;
  return <GarageHome garage={current} />;
}

type Tab = "jobs" | "vehicles";

function GarageHome({ garage }: { garage: Membership }) {
  const { t, i18n } = useTranslation();
  const { signOut } = useSession();
  const lang = uiLang(i18n.language);
  const [tab, setTab] = useState<Tab>("jobs");

  return (
    <Screen title={garage.orgName}>
      <Tabs
        tabs={[
          { value: "jobs", label: t("job.tabJobs") },
          { value: "vehicles", label: t("job.tabVehicles") },
        ]}
        value={tab}
        onChange={setTab}
      />
      {tab === "jobs" ? <JobsTab garage={garage} /> : <VehiclesTab garage={garage} />}
      <Note>{t("home.role", { role: t(`roles.${garage.role}`) })}</Note>
      {garage.role === "owner" ? <Button variant="link" title={t("settings.open")} onPress={() => router.push("/settings")} /> : null}
      <Button
        variant="link"
        title={`${t("common.language")}: ${lang === "ne" ? "English" : "नेपाली"}`}
        onPress={() => setLanguage(lang === "ne" ? "en" : "ne")}
      />
      <Button variant="link" title={t("common.signOut")} onPress={signOut} />
    </Screen>
  );
}
