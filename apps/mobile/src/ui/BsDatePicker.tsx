import { adToBs, BS_MAX_YEAR, BS_MIN_YEAR, BS_MONTHS_EN, BS_MONTHS_NE, bsDaysInMonth, bsToAd, formatBs, nepalToday, toNepaliDigits } from "@garage/core";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { colors, fonts, radius } from "./theme";

/**
 * Nepali (BS) date picker: year − / +, month chips, day chips. Big tap targets, no extra library.
 * Value and onChange use AD "YYYY-MM-DD" (what we store); people only see BS.
 */
export function BsDatePicker({ value, onChange, lang }: { value: string | null; onChange: (iso: string) => void; lang: "ne" | "en" }) {
  const { t } = useTranslation();
  const bs = adToBs(value ?? nepalToday()) ?? adToBs(nepalToday())!;
  const num = (n: number) => (lang === "ne" ? toNepaliDigits(String(n)) : String(n));
  const months = lang === "ne" ? BS_MONTHS_NE : BS_MONTHS_EN;
  const days = bsDaysInMonth(bs.year, bs.month);

  const pick = (year: number, month: number, day: number) => {
    const y = Math.min(Math.max(year, BS_MIN_YEAR), BS_MAX_YEAR);
    const d = Math.min(day, bsDaysInMonth(y, month));
    onChange(bsToAd(y, month, d).toISOString().slice(0, 10));
  };

  return (
    <View style={s.wrap}>
      <Text style={s.value} accessibilityLiveRegion="polite">
        {formatBs(bs, lang)}
      </Text>

      <Text style={s.label}>{t("date.year")}</Text>
      <View style={s.yearRow}>
        <Step label="−" a11y={t("date.prevYear")} disabled={bs.year <= BS_MIN_YEAR} onPress={() => pick(bs.year - 1, bs.month, bs.day)} />
        <Text style={s.year}>{num(bs.year)}</Text>
        <Step label="+" a11y={t("date.nextYear")} disabled={bs.year >= BS_MAX_YEAR} onPress={() => pick(bs.year + 1, bs.month, bs.day)} />
      </View>

      <Text style={s.label}>{t("date.month")}</Text>
      <View style={s.chips}>
        {months.map((m, i) => (
          <Chip key={m} label={m} on={bs.month === i + 1} onPress={() => pick(bs.year, i + 1, bs.day)} />
        ))}
      </View>

      <Text style={s.label}>{t("date.day")}</Text>
      <View style={s.chips}>
        {Array.from({ length: days }, (_, i) => i + 1).map((d) => (
          <Chip key={d} label={num(d)} square on={bs.day === d} onPress={() => pick(bs.year, bs.month, d)} />
        ))}
      </View>
    </View>
  );
}

function Step({ label, a11y, disabled, onPress }: { label: string; a11y: string; disabled?: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={a11y} style={({ pressed }) => [s.step, disabled && s.off, pressed && s.pressed]}>
      <Text style={s.stepText}>{label}</Text>
    </Pressable>
  );
}

function Chip({ label, on, square, onPress }: { label: string; on: boolean; square?: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="radio" accessibilityState={{ selected: on }} style={[s.chip, square && s.square, on && s.chipOn]}>
      <Text style={[s.chipText, on && s.chipTextOn]}>{label}</Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  wrap: { gap: 8 },
  value: { fontFamily: fonts.bold, fontSize: 22, color: colors.primary },
  label: { fontFamily: fonts.semibold, fontSize: 14, color: colors.muted, marginTop: 4 },
  yearRow: { flexDirection: "row", alignItems: "center", gap: 16 },
  year: { fontFamily: fonts.bold, fontSize: 20, color: colors.text, minWidth: 64, textAlign: "center" },
  step: { width: 48, height: 48, borderRadius: radius.button, borderWidth: 1.5, borderColor: colors.primary, alignItems: "center", justifyContent: "center" },
  stepText: { fontFamily: fonts.bold, fontSize: 22, color: colors.primary },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  chip: { borderWidth: 1.5, borderColor: colors.border, backgroundColor: colors.card, borderRadius: radius.pill, paddingHorizontal: 12, minHeight: 44, justifyContent: "center" },
  square: { width: 44, paddingHorizontal: 0, alignItems: "center", borderRadius: radius.button },
  chipOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { fontFamily: fonts.semibold, fontSize: 15, color: colors.text },
  chipTextOn: { color: colors.white },
  off: { opacity: 0.35 },
  pressed: { opacity: 0.75 },
});
