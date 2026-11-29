import { formatPlate, type VehicleAttributes } from "@garage/core";
import type { TFunction } from "i18next";

export type Lang = "en" | "ne";
export const uiLang = (lng: string): Lang => (lng === "en" ? "en" : "ne");

/** +9779841234567 → 9841234567 (staff dial national numbers). */
export const nationalPhone = (e164: string) => e164.replace(/^\+977/, "");

export const plateText = (key: string, lang: Lang) => formatPlate(key, lang);

/** "Honda Shine · दुई पाङ्ग्रे" */
export function vehicleLine(a: Partial<VehicleAttributes>, t: TFunction): string {
  const parts = [[a.make, a.model].filter(Boolean).join(" "), a.kind ? t(`vehicle.kinds.${a.kind}`) : ""];
  return parts.filter(Boolean).join(" · ");
}
