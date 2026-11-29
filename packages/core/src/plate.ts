import { toAsciiDigits, toNepaliDigits } from "./digits";

/**
 * Nepali number-plate normalizer.
 * MUST stay identical to `private.plate_key` in supabase/migrations (…_customers_vehicles.sql).
 * Both are tested against packages/core/test/fixtures/plates.json.
 *
 * Steps: NFC → Nepali digits to 0-9 → uppercase → province names/numbers to "P n" →
 * split into digit runs, Latin letter runs and Devanagari syllables → map letters to Latin codes →
 * drop leading zeros → join with "-". Needs at least one letter and one digit; max 40 chars.
 */

const PROVINCE_NAMES: ReadonlyArray<readonly [string, number]> = [
  ["कोशी|कोसी|KOSHI|KOSI", 1],
  ["मधेश|मधेस|MADHESH|MADHES", 2],
  ["बागमती|BAGMATI", 3],
  ["गण्डकी|गंडकी|GANDAKI", 4],
  ["लुम्बिनी|लुम्बिनि|LUMBINI", 5],
  ["कर्णाली|कर्नाली|KARNALI", 6],
  ["सुदूरपश्चिम|सुदुरपश्चिम|SUDURPASHCHIM|SUDURPASCHIM|SUDURPACHHIM", 7],
];
const PROVINCE_NUMBER = /(प्रदेश|प्र\.?|PRADESH|PROVINCE|PRA\.?)\s*(नं\.?|NO\.?|NUMBER)?\s*([1-7])/g;
const PROVINCE_WORD = /(प्रदेश|PRADESH|PROVINCE)/g;
const TOKEN =
  /[0-9]+|[A-Z]+|(?:[क-ह]़?्)*[क-ह]़?[ा-ौ]?[ँ-ः]?|[ऄ-औ][ँ-ः]?/g;

/** Devanagari syllable → Latin code (zones and vehicle classes). */
const DEVANAGARI: Readonly<Record<string, string>> = {
  मे: "ME", को: "KO", स: "SA", ज: "JA", बा: "BA", ब: "BA", ना: "NA", ग: "GA", लु: "LU", ध: "DHA",
  रा: "RA", भे: "BHE", क: "KA", से: "SE", म: "MA", च: "CHA", प: "PA", ख: "KHA", फ: "PHA", झ: "JHA",
  घ: "GHA", ञ: "NYA", य: "YA",
};
/** Common Latin spellings → canonical code. */
const LATIN_ALIASES: Readonly<Record<string, string>> = {
  CA: "CHA", CH: "CHA", FA: "PHA", PH: "PHA", DH: "DHA", BH: "BHE", JH: "JHA", KH: "KHA", GH: "GHA", NY: "NYA",
};

export function plateKey(input: string): string | null {
  let s = toAsciiDigits((input ?? "").normalize("NFC")).toUpperCase();
  for (const [names, n] of PROVINCE_NAMES) {
    s = s.replace(new RegExp(`(${names})\\s*(प्रदेश|PRADESH|PROVINCE)?`, "g"), ` P${n} `);
  }
  s = s.replace(PROVINCE_NUMBER, " P$3 ").replace(PROVINCE_WORD, " ");

  const parts: string[] = [];
  let hasLetter = false;
  let hasDigit = false;
  for (const [tok] of s.matchAll(TOKEN)) {
    if (/^[0-9]+$/.test(tok)) {
      parts.push(tok.replace(/^0+/, "") || "0");
      hasDigit = true;
    } else if (/^[A-Z]+$/.test(tok)) {
      parts.push(LATIN_ALIASES[tok] ?? tok);
      hasLetter = true;
    } else {
      parts.push(DEVANAGARI[tok] ?? tok);
      hasLetter = true;
    }
  }
  if (!hasLetter || !hasDigit) return null;
  const key = parts.join("-");
  return key.length > 40 ? null : key;
}

const ZONES = "ME|KO|SA|JA|BA|NA|GA|LU|DHA|RA|BHE|KA|SE|MA";
const CLASSES = "KA|CHA|PA|KHA|JA|PHA|GA|JHA|BA|GHA|NYA|YA";
const RECOGNIZED = [
  new RegExp(`^(${ZONES})-\\d{1,3}-(${CLASSES})-\\d{1,4}$`), // old zonal: BA-86-PA-4567
  /^P-[1-7]-\d{1,2}-\d{1,3}-[A-Z]{1,3}-\d{1,4}$/, // provincial: P-3-1-2-PA-5678
  /^\d{1,2}-\d{1,2}-\d{1,3}-[A-Z]{1,3}-\d{1,4}$/, // numeric province prefix: 3-1-1-A-1234
];

/** False means "save it, but show a small 'check plate' mark". */
export function isRecognizedPlate(key: string): boolean {
  return RECOGNIZED.some((re) => re.test(key));
}

const LATIN_TO_DEVANAGARI: Readonly<Record<string, string>> = {
  ME: "मे", KO: "को", SA: "स", JA: "ज", BA: "ब", NA: "ना", GA: "ग", LU: "लु", DHA: "ध", RA: "रा",
  BHE: "भे", KA: "क", SE: "से", MA: "म", CHA: "च", PA: "प", KHA: "ख", PHA: "फ", JHA: "झ", GHA: "घ",
  NYA: "ञ", YA: "य",
};

/** Show a key in clean form for the UI language. */
export function formatPlate(key: string, lang: "en" | "ne"): string {
  const t = key.split("-");
  const out: string[] = [];
  for (let i = 0; i < t.length; i++) {
    const tok = t[i]!;
    const next = t[i + 1];
    if (tok === "P" && next && /^[1-7]$/.test(next)) {
      out.push(lang === "en" ? `P${next}` : `प्रदेश ${toNepaliDigits(next)}`);
      i++;
      continue;
    }
    if (lang === "en") {
      out.push(tok);
    } else if (/^[0-9]+$/.test(tok)) {
      out.push(toNepaliDigits(tok));
    } else if (i === 0 && tok === "BA") {
      out.push("बा"); // zone Bagmati (class BA is ब)
    } else {
      out.push(LATIN_TO_DEVANAGARI[tok] ?? tok);
    }
  }
  return out.join(" ");
}

export type VehicleKindGuess = "two_wheeler" | "car" | "other" | null;
const KIND_BY_CLASS: Readonly<Record<string, Exclude<VehicleKindGuess, null>>> = {
  PA: "two_wheeler", PHA: "two_wheeler", BA: "two_wheeler", A: "two_wheeler", K: "two_wheeler",
  CHA: "car", JA: "car", JHA: "car", NYA: "car", B: "car",
  KA: "other", KHA: "other", GA: "other", GHA: "other", YA: "other",
  C: "other", D: "other", E: "other", F: "other", G: "other", H: "other", I: "other", J: "other",
};

/** Guess the vehicle kind from the class letter (the last letter group). Null = unknown. */
export function guessVehicleKind(key: string): VehicleKindGuess {
  const t = key.split("-");
  if (t.length < 2) return null;
  const letters = t.filter((x, i) => i > 0 && !/^[0-9]+$/.test(x));
  const cls = letters[letters.length - 1];
  return (cls && KIND_BY_CLASS[cls]) || null;
}
