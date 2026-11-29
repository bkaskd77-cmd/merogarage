import { Redirect } from "expo-router";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, View } from "react-native";
import { isConfigured } from "../lib/supabase";
import { useSession } from "../state/session";
import { Note, Screen } from "../ui/kit";
import { colors } from "../ui/theme";

/** Start: send the user to login, garage setup or the Today tab. */
export default function Start() {
  const { t } = useTranslation();
  const { loading, session, offlineUserId, memberships } = useSession();

  if (!isConfigured) {
    return (
      <Screen title={t("app.name")} back={false}>
        <Note tone="danger">{t("errors.notConfigured")}</Note>
      </Screen>
    );
  }
  if (loading) {
    return (
      <View style={{ flex: 1, justifyContent: "center", backgroundColor: colors.bg }}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }
  if (!session && !offlineUserId) return <Redirect href="/login" />;
  if (!memberships[0]) return <Redirect href="/create-garage" />;
  return <Redirect href="/today" />;
}
