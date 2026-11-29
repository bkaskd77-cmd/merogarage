import { toAsciiDigits } from "./digits";

/**
 * Nepali mobile numbers: 10 digits starting with 96, 97 or 98
 * (NTC, Ncell, Smart and others). Landlines are not accepted for login/SMS.
 */
const NEPAL_MOBILE = /^9[678]\d{8}$/;

export type PhoneResult =
  | { ok: true; national: string; e164: string }
  | { ok: false; reason: "empty" | "invalid" };

/**
 * Normalize user input to a Nepali mobile number.
 * Accepts spaces, dashes, brackets, Devanagari digits and the prefixes +977, 977, 00977.
 */
export function parseNepalMobile(input: string): PhoneResult {
  const raw = toAsciiDigits(input ?? "").trim();
  if (raw === "") return { ok: false, reason: "empty" };
  let digits = raw.replace(/[\s\-().]/g, "");
  if (digits.startsWith("+977")) digits = digits.slice(4);
  else if (digits.startsWith("00977")) digits = digits.slice(5);
  else if (digits.startsWith("977") && digits.length === 13) digits = digits.slice(3);
  if (!NEPAL_MOBILE.test(digits)) return { ok: false, reason: "invalid" };
  return { ok: true, national: digits, e164: `+977${digits}` };
}

/** Mask a phone number for logs and analytics, e.g. 98XXXXXX67. Never log full numbers. */
export function maskPhone(phone: string): string {
  const d = toAsciiDigits(phone).replace(/\D/g, "");
  const national = d.length > 10 ? d.slice(-10) : d;
  if (national.length < 4) return "X".repeat(national.length);
  return `${national.slice(0, 2)}${"X".repeat(national.length - 4)}${national.slice(-2)}`;
}
