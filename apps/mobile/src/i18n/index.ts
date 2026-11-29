import AsyncStorage from "@react-native-async-storage/async-storage";
import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import { en, ne } from "./strings";

export type Lang = "ne" | "en";
const KEY = "app.lang";

i18n.use(initReactI18next).init({
  resources: { ne: { translation: ne }, en: { translation: en } },
  lng: "ne", // Nepali first
  fallbackLng: "ne",
  interpolation: { escapeValue: false },
  returnNull: false,
});

/** Load the saved language choice (call once at startup). */
export async function loadLanguage(): Promise<void> {
  const saved = await AsyncStorage.getItem(KEY);
  if (saved === "en" || saved === "ne") await i18n.changeLanguage(saved);
}

export async function setLanguage(lang: Lang): Promise<void> {
  await i18n.changeLanguage(lang);
  await AsyncStorage.setItem(KEY, lang);
}

export default i18n;
