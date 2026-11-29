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
});
