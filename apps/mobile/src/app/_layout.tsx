import "../lib/perf"; // first: start-time measurement
import { Mukta_400Regular } from "@expo-google-fonts/mukta/400Regular";
import { Mukta_600SemiBold } from "@expo-google-fonts/mukta/600SemiBold";
import { Mukta_700Bold } from "@expo-google-fonts/mukta/700Bold";
import { useFonts } from "expo-font";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect, useState } from "react";
import "../i18n";
import { loadLanguage } from "../i18n";
import { SessionProvider } from "../state/session";
import { colors } from "../ui/theme";

export default function RootLayout() {
  const [ready, setReady] = useState(false);
  // Only the three weights we use are bundled (each Mukta file carries Nepali and English).
  const [fontsLoaded, fontError] = useFonts({ Mukta_400Regular, Mukta_600SemiBold, Mukta_700Bold });
  useEffect(() => {
    loadLanguage().finally(() => setReady(true));
  }, []);
  // The session starts loading at once, while fonts and language load (not after them).
  return (
    <SessionProvider>
      <StatusBar style="dark" />
      {ready && (fontsLoaded || fontError) ? <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }} /> : null}
    </SessionProvider>
  );
}
