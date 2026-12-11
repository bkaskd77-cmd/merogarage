import { Redirect } from "expo-router";
import { useEffect } from "react";
import { syncNow } from "../../lib/sync";
import { Tabs } from "expo-router/tabs";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useSession } from "../../state/session";
import { Icon } from "../../ui/icons";
import { tabScreenOptions } from "../../ui/tabBar";
import { colors } from "../../ui/theme";

/** Bottom tab bar: Today, Jobs, Vehicles, Udharo, Settings. Only for a signed-in user with a garage. */
export default function TabsLayout() {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { loading, session, offlineUserId, memberships } = useSession();
  useEffect(() => {
    if (!loading && (session || offlineUserId)) void syncNow(); // send changes left from last time
  }, [loading, session, offlineUserId]);

  if (loading) {
    return (
      <View style={{ flex: 1, justifyContent: "center", backgroundColor: colors.bg }}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }
  if (!session && !offlineUserId) return <Redirect href="/login" />;
  if (!memberships[0]) return <Redirect href="/create-garage" />;

  return (
    <Tabs
      screenOptions={tabScreenOptions(insets.bottom)}
    >
      <Tabs.Screen name="today" options={{ title: t("tabs.today"), tabBarIcon: ({ color }) => <Icon name="today" color={color} /> }} />
      <Tabs.Screen name="jobs" options={{ title: t("tabs.jobs"), tabBarIcon: ({ color }) => <Icon name="jobs" color={color} /> }} />
      <Tabs.Screen name="vehicles" options={{ title: t("tabs.vehicles"), tabBarIcon: ({ color }) => <Icon name="vehicles" color={color} /> }} />
      <Tabs.Screen name="dues" options={{ title: t("tabs.dues"), tabBarIcon: ({ color }) => <Icon name="dues" color={color} /> }} />
      <Tabs.Screen name="settings" options={{ title: t("tabs.settings"), tabBarIcon: ({ color }) => <Icon name="settings" color={color} /> }} />
    </Tabs>
  );
}
