import { Redirect } from "expo-router";
import { Tabs } from "expo-router/tabs";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Icon } from "../../ui/icons";
import { tabScreenOptions } from "../../ui/tabBar";

/** Developer-only: the real tab bar around the preview page, to check the bottom of the screen. Not in release builds. */
export default function DevLayout() {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  if (!__DEV__) return <Redirect href="/" />;
  return (
    <Tabs screenOptions={tabScreenOptions(insets.bottom)}>
      <Tabs.Screen name="index" options={{ title: t("tabs.today"), tabBarIcon: ({ color }) => <Icon name="today" color={color} /> }} />
      <Tabs.Screen name="jobs" options={{ title: t("tabs.jobs"), tabBarIcon: ({ color }) => <Icon name="jobs" color={color} /> }} />
      <Tabs.Screen name="vehicles" options={{ title: t("tabs.vehicles"), tabBarIcon: ({ color }) => <Icon name="vehicles" color={color} /> }} />
      <Tabs.Screen name="dues" options={{ title: t("tabs.dues"), tabBarIcon: ({ color }) => <Icon name="dues" color={color} /> }} />
      <Tabs.Screen name="settings" options={{ title: t("tabs.settings"), tabBarIcon: ({ color }) => <Icon name="settings" color={color} /> }} />
    </Tabs>
  );
}
