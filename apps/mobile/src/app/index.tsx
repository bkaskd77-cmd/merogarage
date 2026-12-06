import AsyncStorage from "@react-native-async-storage/async-storage";
import { Redirect } from "expo-router";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, View } from "react-native";
import { isConfigured } from "../lib/supabase";
import { OWNER_MODE_KEY, useSession } from "../state/session";
import { Note, Screen } from "../ui/kit";
import { colors } from "../ui/theme";

/** Start: send the user to login, the owner side, garage setup or the Today tab. */
export default function Start() {
  const { t } = useTranslation();
  const { loading, session, offlineUserId, memberships } = useSession();
  const [ownerMode, setOwnerMode] = useState<boolean | null>(null);
  useEffect(() => {
    AsyncStorage.getItem(OWNER_MODE_KEY)
      .then((v) => setOwnerMode(v === "1"))
      .catch(() => setOwnerMode(false));
  }, []);

  if (!isConfigured) {
    return (
      <Screen title={t("app.name")} back={false}>
        <Note tone="danger">{t("errors.notConfigured")}</Note>
      </Screen>
    );
  }
  if (loading || ownerMode === null) {
    return (
      <View style={{ flex: 1, justifyContent: "center", backgroundColor: colors.bg }}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }
  if (!session && !offlineUserId) return <Redirect href="/login" />;
  if (!memberships[0]) return <Redirect href={ownerMode ? "/owner/home" : "/create-garage"} />;
  return <Redirect href="/today" />;
}
