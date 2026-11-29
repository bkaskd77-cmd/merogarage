import { Redirect } from "expo-router";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, View } from "react-native";
import { setLanguage } from "../i18n";
import { isConfigured } from "../lib/supabase";
import { useSession } from "../state/session";
import { Button, Note, Screen } from "../ui/kit";

export default function Home() {
  const { t, i18n } = useTranslation();
  const { loading, session, memberships, signOut } = useSession();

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

  return (
    <Screen title={current.orgName}>
      <Note>{t("home.welcome")}</Note>
      <Note>{t("home.role", { role: t(`roles.${current.role}`) })}</Note>
      <Note>{t("home.nextSteps")}</Note>
      <Button
        variant="link"
        title={`${t("common.language")}: ${i18n.language === "ne" ? "English" : "नेपाली"}`}
        onPress={() => setLanguage(i18n.language === "ne" ? "en" : "ne")}
      />
      <Button variant="link" title={t("common.signOut")} onPress={signOut} />
    </Screen>
  );
}
