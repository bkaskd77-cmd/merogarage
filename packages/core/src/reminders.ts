import { z } from "zod";
import { adToBs, formatBs } from "./bs";
import { toNepaliDigits } from "./digits";
import { formatPlate } from "./plate";
import { isoDateSchema, VEHICLE_KINDS, type VehicleKind } from "./schemas";

/**
 * Reminders (Step 5). Free now: the garage sends from its own phone (WhatsApp/SMS, message prefilled).
 * Rules here MUST match the database (…_reminders.sql): dates are Nepal calendar days (UTC+5:45),
 * night lock 21:00–07:00, at most one sent per vehicle and kind every 7 days.
 */

export const REMINDER_KINDS = ["service", "bluebook", "insurance", "custom"] as const;
export type ReminderKind = (typeof REMINDER_KINDS)[number];
export const SEND_CHANNELS = ["whatsapp", "sms", "call"] as const;
export type SendChannel = (typeof SEND_CHANNELS)[number];

export const DEFAULT_SERVICE_DAYS: Readonly<Record<VehicleKind, number>> = { two_wheeler: 90, car: 180, other: 180 };
export const SERVICE_DAY_OPTIONS = [30, 60, 90, 120, 180, 365] as const;
export const MIN_SERVICE_DAYS = 15;
export const MAX_SERVICE_DAYS = 730;
export const SNOOZE_DAYS = 3;
export const OVERDUE_WINDOW_DAYS = 30;
export const SOON_WINDOW_DAYS = 7;
export const MIN_GAP_DAYS = 7;
/** Bluebook and insurance reminders come this many days before the date. */
export const EXPIRY_LEAD_DAYS = 7;
export const VEHICLE_DATE_KINDS = ["bluebook", "insurance"] as const;
export type VehicleDateKind = (typeof VEHICLE_DATE_KINDS)[number];
export const MAX_CUSTOM_PER_VEHICLE = 10;
/** Furthest reminder date the server accepts (about 3 years). */
export const MAX_AHEAD_DAYS = 1100;
const EARLIEST_VEHICLE_DATE = "2015-01-01";
const MAX_VEHICLE_DATE_AHEAD = 1095;
/** The server still records a send confirmed up to 15 minutes after the 21:00 lock (tap before 21:00, "Sent?" after). */
export const LOG_GRACE_MINUTES = 15;

const NPT_OFFSET_MIN = 5 * 60 + 45; // Nepal: UTC+5:45, no daylight saving
const DAY_MS = 86_400_000;

/** Minutes since midnight in Nepal. */
function nepalMinutes(now: Date): number {
  return (((now.getUTCHours() * 60 + now.getUTCMinutes() + NPT_OFFSET_MIN) % 1440) + 1440) % 1440;
}

/** Today's calendar date in Nepal, "YYYY-MM-DD" (AD). */
export function nepalToday(now: Date = new Date()): string {
  return new Date(now.getTime() + NPT_OFFSET_MIN * 60_000).toISOString().slice(0, 10);
}

/** "2026-11-29" + 3 → "2026-12-02". */
export function addDays(isoDate: string, days: number): string {
  return new Date(Date.parse(`${isoDate.slice(0, 10)}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

/** Whole days from a to b (b − a). */
export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b.slice(0, 10)}T00:00:00Z`) - Date.parse(`${a.slice(0, 10)}T00:00:00Z`)) / DAY_MS);
}

/** Night lock: no reminders 21:00–07:00 Nepal time (CLAUDE.md rule 7). The app locks the send buttons. */
export function isQuietHours(now: Date = new Date()): boolean {
  const m = nepalMinutes(now);
  return m >= 21 * 60 || m < 7 * 60;
}

/** Server rule for recording a send: same night lock, with a short grace after 21:00. */
export function canLogSend(now: Date = new Date()): boolean {
  const m = nepalMinutes(now);
  return m >= 7 * 60 && m < 21 * 60 + LOG_GRACE_MINUTES;
}

export const serviceDaysSchema = z.strictObject(
  Object.fromEntries(VEHICLE_KINDS.map((k) => [k, z.number().int().min(MIN_SERVICE_DAYS).max(MAX_SERVICE_DAYS)])) as Record<
    VehicleKind,
    z.ZodNumber
  >,
);
export type ServiceDays = Record<VehicleKind, number>;

/** The garage's interval for this vehicle kind, falling back to the defaults (90 two-wheeler, 180 others). */
export function serviceDaysFor(kind: VehicleKind | null | undefined, settings?: Partial<ServiceDays> | null): number {
  const k: VehicleKind = kind && (VEHICLE_KINDS as readonly string[]).includes(kind) ? kind : "other";
  return settings?.[k] ?? DEFAULT_SERVICE_DAYS[k];
}

/** Next service reminder date when a job is delivered: the Nepal delivery date + the interval. */
export function nextServiceOn(deliveredAt: string | Date, kind: VehicleKind | null | undefined, settings?: Partial<ServiceDays> | null): string {
  const d = typeof deliveredAt === "string" ? new Date(deliveredAt) : deliveredAt;
  return addDays(nepalToday(d), serviceDaysFor(kind, settings));
}

/** The day a reminder shows up: its due date, or later if snoozed. */
export function remindOn(r: { due_on: string; snoozed_until?: string | null }): string {
  return r.snoozed_until && r.snoozed_until > r.due_on ? r.snoozed_until : r.due_on;
}

/** The attributes key that holds a vehicle date. */
export const vehicleDateKey = (kind: VehicleDateKind) => `${kind}_expiry` as const;

/** Bluebook/insurance: the reminder is due 7 days before the date (the server keeps them in step). */
export const remindFromExpiry = (expiry: string) => addDays(expiry, -EXPIRY_LEAD_DAYS);
export const expiryFromDue = (dueOn: string) => addDays(dueOn, EXPIRY_LEAD_DAYS);

/** Is this a real calendar date (no 31 Feb)? */
function isRealDate(iso: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
  const t = Date.parse(`${iso}T00:00:00Z`);
  return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === iso;
}

/** Bluebook/insurance date: from 2015 up to 3 years ahead (must match the database). */
export function vehicleDateOk(iso: string, today: string = nepalToday()): boolean {
  return isRealDate(iso) && iso >= EARLIEST_VEHICLE_DATE && daysBetween(today, iso) <= MAX_VEHICLE_DATE_AHEAD;
}

/** Will a reminder be made for this vehicle date? Not if it ended more than ~a month ago. */
export function vehicleDateGetsReminder(iso: string, today: string = nepalToday()): boolean {
  return daysBetween(today, remindFromExpiry(iso)) >= -OVERDUE_WINDOW_DAYS;
}

/** A custom reminder: what to remind about, and when (today up to about 3 years ahead). */
export const customReminderSchema = z.object({
  note: z.string().trim().min(1, "reminder.note").max(120, "reminder.note"),
  dueOn: isoDateSchema,
});
export function customDateOk(iso: string, today: string = nepalToday()): boolean {
  const d = isRealDate(iso) ? daysBetween(today, iso) : -1;
  return d >= 0 && d <= MAX_AHEAD_DAYS;
}

export type ReminderGroup = "overdue" | "today" | "soon";

/** Overdue (up to 30 days), today, or the next 7 days; null = not in the list. */
export function reminderGroup(on: string, today: string): ReminderGroup | null {
  const d = daysBetween(today, on);
  if (d === 0) return "today";
  if (d < 0) return d >= -OVERDUE_WINDOW_DAYS ? "overdue" : null;
  return d <= SOON_WINDOW_DAYS ? "soon" : null;
}

export type ReminderMessageInput = {
  lang: "ne" | "en";
  kind: ReminderKind;
  customerName: string;
  garageName: string;
  garagePhone: string; // +977…
  plateKey: string;
  /** For bluebook/insurance: the expiry date (AD "YYYY-MM-DD"), shown in BS. */
  dateOn?: string | null;
  note?: string | null;
};

/** The reminder text, in the garage's name, always with the opt-out line. Never marketing. */
export function reminderMessage(m: ReminderMessageInput): string {
  const national = m.garagePhone.replace(/^\+977/, "");
  const name = m.customerName.trim();
  const garage = m.garageName.trim();
  const note = (m.note ?? "").trim();
  const bs = m.dateOn ? adToBs(m.dateOn) : null;
  if (m.lang === "ne") {
    const plate = formatPlate(m.plateKey, "ne");
    const date = bs ? formatBs(bs, "ne") : "";
    const what: Record<ReminderKind, string> = {
      service: `तपाईंको ${plate} को सर्भिस गर्ने समय भयो।`,
      bluebook: date ? `तपाईंको ${plate} को ब्लुबुक नवीकरण मिति ${date} नजिकिँदैछ।` : `तपाईंको ${plate} को ब्लुबुक नवीकरण गर्ने समय भयो।`,
      insurance: date ? `तपाईंको ${plate} को बीमा ${date} मा सकिँदैछ।` : `तपाईंको ${plate} को बीमा नवीकरण गर्ने समय भयो।`,
      custom: note ? `तपाईंको ${plate}: ${note}` : `तपाईंको ${plate} को जाँच गर्ने समय भयो।`,
    };
    return `नमस्ते ${name} जी, ${garage}: ${what[m.kind]} आउनुअघि फोन गर्नुहोस्: ${toNepaliDigits(national)}। रिमाइन्डर नचाहिए 'रोक' लेखेर पठाउनुहोस्।`;
  }
  const plate = formatPlate(m.plateKey, "en");
  const date = bs ? formatBs(bs, "en") : "";
  const what: Record<ReminderKind, string> = {
    service: `your ${plate} is due for service.`,
    bluebook: date ? `the bluebook renewal for ${plate} is due on ${date}.` : `the bluebook for ${plate} is due for renewal.`,
    insurance: date ? `the insurance for ${plate} ends on ${date}.` : `the insurance for ${plate} is due for renewal.`,
    custom: note ? `${plate}: ${note}` : `your ${plate} is due for a check.`,
  };
  return `Hello ${name}, ${garage}: ${what[m.kind]} Please call before you come: ${national}. Reply 'STOP' if you don't want reminders.`;
}

/** Opens that customer's WhatsApp chat with the text written (wa.me wants the number without "+"). */
export function whatsappUrl(phoneE164: string, text: string): string {
  return `https://wa.me/${phoneE164.replace(/^\+/, "")}?text=${encodeURIComponent(text)}`;
}

/** Opens the SMS app to that number with the text written. */
export function smsUrl(phoneE164: string, text: string): string {
  return `sms:${phoneE164}?body=${encodeURIComponent(text)}`;
}
