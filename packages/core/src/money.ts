import { toNepaliDigits } from "./digits";

/** All money is stored as integer paisa (1 rupee = 100 paisa). */
export type Paisa = number;

/** Parse a rupee amount typed by a user ("1,250.50", "१२५०") into integer paisa. Returns null if invalid. */
export function rupeesToPaisa(input: string | number): Paisa | null {
  const text = typeof input === "number" ? String(input) : input;
  const cleaned = text
    .replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - 0x0966))
    .replace(/[,\s]/g, "")
    .replace(/^(रु\.?|Rs\.?|NPR)/i, "");
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  const [whole, frac = ""] = cleaned.split(".");
  const paisa = Number(whole) * 100 + Number(frac.padEnd(2, "0"));
  return Number.isSafeInteger(paisa) ? paisa : null;
}

/** Group digits the South Asian way: 1,23,45,678 */
function groupLakh(whole: string): string {
  if (whole.length <= 3) return whole;
  const last3 = whole.slice(-3);
  const rest = whole.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ",");
  return `${rest},${last3}`;
}

/** Format paisa as "रु 1,23,456" (no decimals when whole rupees) or "रु 1,250.50". */
export function formatNpr(paisa: Paisa, locale: "ne" | "en" = "ne"): string {
  if (!Number.isSafeInteger(paisa)) throw new Error("paisa must be a safe integer");
  const negative = paisa < 0;
  const abs = Math.abs(paisa);
  const whole = groupLakh(String(Math.floor(abs / 100)));
  const rem = abs % 100;
  let text = rem === 0 ? whole : `${whole}.${String(rem).padStart(2, "0")}`;
  if (locale === "ne") text = toNepaliDigits(text);
  return `${negative ? "-" : ""}${locale === "ne" ? "रु" : "Rs"} ${text}`;
}

/** Sum paisa values safely. */
export function sumPaisa(values: readonly Paisa[]): Paisa {
  const total = values.reduce((a, b) => a + b, 0);
  if (!Number.isSafeInteger(total)) throw new Error("total out of range");
  return total;
}
