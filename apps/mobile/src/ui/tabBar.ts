import type { BottomTabNavigationOptions } from "expo-router/tabs";
import { colors, fonts, lh } from "./theme";

/**
 * Look of the bottom tab bar. One place, so the app and the dev preview show the same bar.
 * Each tab is 60 tall inside: 5 padding + 28 icon + 22 label (Mukta 13 needs 22) + 5 padding. With less, the label is cut.
 */
export function tabScreenOptions(bottomInset: number): BottomTabNavigationOptions {
  return {
    headerShown: false,
    tabBarActiveTintColor: colors.primary,
    tabBarInactiveTintColor: colors.muted,
    tabBarStyle: { backgroundColor: colors.card, borderTopColor: colors.border, height: 70 + bottomInset, paddingTop: 5, paddingBottom: 4 + bottomInset },
    tabBarLabelStyle: { fontFamily: fonts.semibold, fontSize: 13, lineHeight: lh(13) },
  };
}
