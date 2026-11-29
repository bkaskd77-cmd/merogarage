import type { ReactNode } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type TextInputProps } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

export const colors = { primary: "#0B6E4F", text: "#1A1A1A", muted: "#5F6B66", border: "#C9D3CF", danger: "#B42318", bg: "#FFFFFF" };

export function Screen({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <SafeAreaView style={s.safe}>
      <ScrollView contentContainerStyle={s.container} keyboardShouldPersistTaps="handled">
        {title ? <Text style={s.title}>{title}</Text> : null}
        {children}
      </ScrollView>
    </SafeAreaView>
  );
}

export function Field({ label, error, ...props }: TextInputProps & { label: string; error?: string | null }) {
  return (
    <View style={s.field}>
      <Text style={s.label}>{label}</Text>
      <TextInput placeholderTextColor={colors.muted} style={[s.input, error ? s.inputError : null]} {...props} />
      {error ? <Text style={s.error}>{error}</Text> : null}
    </View>
  );
}

export function Button({ title, onPress, busy, variant = "primary" }: { title: string; onPress: () => void; busy?: boolean; variant?: "primary" | "link" }) {
  if (variant === "link") {
    return (
      <Pressable onPress={onPress} accessibilityRole="button" style={s.link}>
        <Text style={s.linkText}>{title}</Text>
      </Pressable>
    );
  }
  return (
    <Pressable onPress={busy ? undefined : onPress} accessibilityRole="button" accessibilityState={{ busy: !!busy, disabled: !!busy }} style={({ pressed }) => [s.button, (pressed || busy) && s.buttonPressed]}>
      {busy ? <ActivityIndicator color="#fff" /> : <Text style={s.buttonText}>{title}</Text>}
    </Pressable>
  );
}

/** A row of choice pills (one selected). Big tap targets for cheap phones. */
export function Choices<T extends string>({ label, options, value, onChange }: { label: string; options: ReadonlyArray<{ value: T; label: string }>; value: T | undefined; onChange: (v: T) => void }) {
  return (
    <View style={s.field}>
      <Text style={s.label}>{label}</Text>
      <View style={s.chips}>
        {options.map((o) => {
          const on = o.value === value;
          return (
            <Pressable key={o.value} onPress={() => onChange(o.value)} accessibilityRole="radio" accessibilityState={{ selected: on }} style={[s.chip, on && s.chipOn]}>
              <Text style={[s.chipText, on && s.chipTextOn]}>{o.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** Several choice pills that can be on at the same time. */
export function MultiChoices<T extends string>({ label, options, values, onToggle }: { label: string; options: ReadonlyArray<{ value: T; label: string }>; values: readonly T[]; onToggle: (v: T) => void }) {
  return (
    <View style={s.field}>
      <Text style={s.label}>{label}</Text>
      <View style={s.chips}>
        {options.map((o) => {
          const on = values.includes(o.value);
          return (
            <Pressable key={o.value} onPress={() => onToggle(o.value)} accessibilityRole="checkbox" accessibilityState={{ checked: on }} style={[s.chip, on && s.chipOn]}>
              <Text style={[s.chipText, on && s.chipTextOn]}>{o.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** Two big tabs at the top of a screen. */
export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: ReadonlyArray<{ value: T; label: string }>; value: T; onChange: (v: T) => void }) {
  return (
    <View style={s.tabs} accessibilityRole="tablist">
      {tabs.map((tb) => {
        const on = tb.value === value;
        return (
          <Pressable key={tb.value} onPress={() => onChange(tb.value)} accessibilityRole="tab" accessibilityState={{ selected: on }} style={[s.tab, on && s.tabOn]}>
            <Text style={[s.tabText, on && s.tabTextOn]}>{tb.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** A label on the left, a value on the right (totals). */
export function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <View style={s.row}>
      <Text style={[s.rowText, strong && s.rowStrong]}>{label}</Text>
      <Text style={[s.rowText, strong && s.rowStrong]}>{value}</Text>
    </View>
  );
}

export function Check({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <Pressable onPress={() => onChange(!value)} accessibilityRole="checkbox" accessibilityState={{ checked: value }} style={s.check}>
      <View style={[s.box, value && s.boxOn]}>{value ? <Text style={s.tick}>✓</Text> : null}</View>
      <Text style={s.checkText}>{label}</Text>
    </Pressable>
  );
}

/** Tappable list row: bold title, small subtitle. */
export function Item({ title, subtitle, onPress }: { title: string; subtitle?: string; onPress?: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole={onPress ? "button" : undefined} style={({ pressed }) => [s.item, pressed && onPress && s.buttonPressed]}>
      <Text style={s.itemTitle}>{title}</Text>
      {subtitle ? <Text style={s.itemSub}>{subtitle}</Text> : null}
    </Pressable>
  );
}

export function Heading({ children }: { children: ReactNode }) {
  return <Text style={s.heading}>{children}</Text>;
}

export function Note({ children, tone = "muted" }: { children: ReactNode; tone?: "muted" | "danger" }) {
  return <Text style={[s.note, tone === "danger" && { color: colors.danger }]}>{children}</Text>;
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  container: { padding: 20, gap: 14 },
  title: { fontSize: 24, fontWeight: "700", color: colors.text, marginBottom: 6 },
  field: { gap: 6 },
  label: { fontSize: 16, color: colors.text, fontWeight: "600" },
  input: { borderWidth: 1.5, borderColor: colors.border, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 12, fontSize: 18, color: colors.text },
  inputError: { borderColor: colors.danger },
  error: { color: colors.danger, fontSize: 14 },
  button: { backgroundColor: colors.primary, borderRadius: 12, paddingVertical: 16, alignItems: "center", minHeight: 56, justifyContent: "center" },
  buttonPressed: { opacity: 0.8 },
  buttonText: { color: "#fff", fontSize: 18, fontWeight: "700" },
  link: { paddingVertical: 10, alignItems: "center" },
  linkText: { color: colors.primary, fontSize: 16, fontWeight: "600" },
  note: { fontSize: 15, color: colors.muted, lineHeight: 22 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { borderWidth: 1.5, borderColor: colors.border, borderRadius: 20, paddingHorizontal: 14, paddingVertical: 10, minHeight: 44, justifyContent: "center" },
  chipOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { fontSize: 16, color: colors.text },
  chipTextOn: { color: "#fff", fontWeight: "700" },
  check: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 8, minHeight: 44 },
  box: { width: 28, height: 28, borderRadius: 6, borderWidth: 2, borderColor: colors.border, alignItems: "center", justifyContent: "center" },
  boxOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  tick: { color: "#fff", fontSize: 18, fontWeight: "700" },
  checkText: { flex: 1, fontSize: 16, color: colors.text, lineHeight: 22 },
  item: { borderWidth: 1, borderColor: colors.border, borderRadius: 12, padding: 14, gap: 4, minHeight: 56 },
  itemTitle: { fontSize: 18, fontWeight: "700", color: colors.text },
  itemSub: { fontSize: 15, color: colors.muted },
  tabs: { flexDirection: "row", borderWidth: 1.5, borderColor: colors.primary, borderRadius: 12, overflow: "hidden" },
  tab: { flex: 1, paddingVertical: 12, alignItems: "center", minHeight: 48, justifyContent: "center" },
  tabOn: { backgroundColor: colors.primary },
  tabText: { fontSize: 17, fontWeight: "600", color: colors.primary },
  tabTextOn: { color: "#fff" },
  row: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 4 },
  rowText: { fontSize: 16, color: colors.text },
  rowStrong: { fontSize: 19, fontWeight: "700" },
  heading: { fontSize: 18, fontWeight: "700", color: colors.text, marginTop: 8 },
});
