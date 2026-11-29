import { formatBs, formatPlate, nepalDateBs, type VehicleAttributes } from "@garage/core";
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

const pad = (n: number) => String(n).padStart(2, "0");
const dayStart = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

/** "आज 15:30", "हिजो 10:05", "३ दिन अघि" (relative, so no AD/BS date is shown; BS dates come with receipts). */
export function relTime(iso: string, t: TFunction, lang: Lang): string {
  const d = new Date(iso);
  const days = Math.round((dayStart(d) - dayStart(new Date())) / 86_400_000);
  let time = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  if (lang === "ne") time = time.replace(/[0-9]/g, (x) => String.fromCharCode(0x0966 + Number(x)));
  if (days === 0) return t("time.today", { time });
  if (days === -1) return t("time.yesterday", { time });
  if (days === 1) return t("time.tomorrow", { time });
  const n = lang === "ne" ? String(Math.abs(days)).replace(/[0-9]/g, (x) => String.fromCharCode(0x0966 + Number(x))) : String(Math.abs(days));
  return days < 0 ? t("time.daysAgo", { n }) : t("time.inDays", { n });
}

/** Today or tomorrow at 18:00 local time, as ISO (UTC). */
export function eveningIso(daysFromNow: 0 | 1): string {
  const d = new Date();
  d.setDate(d.getDate() + daysFromNow);
  d.setHours(18, 0, 0, 0);
  return d.toISOString();
}

/** A stored UTC time as a Nepali (BS) date: "२०८३ मंसिर १३" / "13 Mangsir 2083". */
export function bsDate(iso: string, lang: Lang): string {
  const bs = nepalDateBs(iso);
  return bs ? formatBs(bs, lang) : iso.slice(0, 10);
}
