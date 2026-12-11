import { router, useCanGoBack } from "expo-router";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, Dimensions, Keyboard, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type HostInstance, type ScrollViewInstance, type TextInputProps } from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { useNet } from "../lib/net";
import { useQueue } from "../lib/queue";
import { Icon, type IconName } from "./icons";
import { colors as theme, fonts, lh, radius } from "./theme";

/** Shared building blocks in design direction A "Workshop Green". Screens use only these for the look. */

export const colors = theme;

type ScreenProps = {
  title?: string;
  /** Small line above the title (e.g. the BS date). */
  subtitle?: string;
  /** Show the back arrow (default: when there is a screen to go back to). */
  back?: boolean;
  /** Extra button(s) on the right of the top bar. */
  right?: ReactNode;
  /** Floating action button, kept above the content. */
  fab?: ReactNode;
  /** What the back arrow does instead of leaving the screen (e.g. close a form inside the screen). */
  onBack?: () => void;
  children: ReactNode;
};

/** Lets a Field tell its Screen that it got the focus, so the Screen can keep it above the keyboard. */
const ScreenKeyboard = createContext<{ focused: () => void } | null>(null);
const KEYBOARD_GAP = 16;
/** The text field that has the keyboard now (phones only; the web build has no such call, so it gives null). */
function focusedInput(): HostInstance | null {
  const state = TextInput.State as Partial<typeof TextInput.State>;
  return typeof state.currentlyFocusedInput === "function" ? (state.currentlyFocusedInput() ?? null) : null;
}

export function Screen({ title, subtitle, back, right, fab, onBack, children }: ScreenProps) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const canGoBack = useCanGoBack();
  const canBack = !!onBack || (back ?? canGoBack);

  // The keyboard must never cover the field being typed in. Android apps are edge-to-edge, so the window does not
  // shrink for the keyboard. Instead: extra space under the content (so the last field can scroll up), and the
  // focused field is scrolled to just above the keyboard. Only the Screen that holds the focused field acts
  // (screens under it stay mounted and must not scroll).
  const scrollRef = useRef<ScrollViewInstance>(null);
  const areaRef = useRef<HostInstance>(null);
  const scrollY = useRef(0);
  const keyboardTop = useRef<number | null>(null);
  const mine = useRef<HostInstance | null>(null); // the last field focused in this Screen
  const isMine = () => {
    const input = focusedInput();
    return !!input && input === mine.current;
  };
  const [keyboardPad, setKeyboardPad] = useState(0);

  const reveal = useCallback(() => {
    const top = keyboardTop.current;
    const input = focusedInput();
    if (top == null || !input || input !== mine.current) return;
    input.measureInWindow((_x, y, _w, h) => {
      const hidden = y + h + KEYBOARD_GAP - top;
      if (hidden > 0) scrollRef.current?.scrollTo({ y: scrollY.current + hidden, animated: true });
    });
  }, []);

  useEffect(() => {
    const show = Keyboard.addListener("keyboardDidShow", (e) => {
      if (!isMine()) return;
      // Some Android versions leave the navigation bar out of one of these numbers: take the higher keyboard top.
      const { screenY, height } = e.endCoordinates;
      const top = Math.min(screenY, Dimensions.get("screen").height - height);
      keyboardTop.current = top;
      areaRef.current?.measureInWindow((_x, y, _w, h) => {
        setKeyboardPad(Math.max(0, Math.ceil(y + h - top)));
        setTimeout(reveal, 60); // after the extra space is laid out
      });
    });
    const hide = Keyboard.addListener("keyboardDidHide", () => {
      keyboardTop.current = null;
      setKeyboardPad(0);
    });
    return () => {
      show.remove();
      hide.remove();
    };
  }, [reveal]);

  const keyboard = useMemo(
    () => ({
      focused: () => {
        mine.current = focusedInput();
        setTimeout(reveal, 60); // moving to the next field while the keyboard is open
      },
    }),
    [reveal],
  );

  return (
    <ScreenKeyboard.Provider value={keyboard}>
      <SafeAreaView edges={["top", "left", "right"]} style={s.safe}>
        {title ? (
          <View style={s.bar}>
            {canBack ? <IconButton icon="back" label={t("common.back")} onPress={onBack ?? (() => router.back())} plain /> : null}
            <View style={s.barText}>
              {subtitle ? <Text style={s.barSub}>{subtitle}</Text> : null}
              <Text style={s.barTitle} numberOfLines={1} accessibilityRole="header">
                {title}
              </Text>
            </View>
            {right}
          </View>
        ) : null}
        <OfflineBar />
        <View ref={areaRef} style={s.flex} collapsable={false}>
          <ScrollView
            ref={scrollRef}
            contentContainerStyle={[s.container, { paddingBottom: (fab ? 96 : 24) + insets.bottom + keyboardPad }]}
            keyboardShouldPersistTaps="handled"
            onScroll={(e) => (scrollY.current = e.nativeEvent.contentOffset.y)}
            scrollEventThrottle={32}
          >
            {children}
          </ScrollView>
        </View>
        {fab}
      </SafeAreaView>
    </ScreenKeyboard.Provider>
  );
}

export function IconButton({ icon, label, onPress, plain }: { icon: IconName; label: string; onPress: () => void; plain?: boolean }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} hitSlop={4} style={({ pressed }) => [s.iconBtn, plain && s.iconBtnPlain, pressed && s.pressed]}>
      <Icon name={icon} color={colors.text} size={22} />
    </Pressable>
  );
}

/** Round floating button above the tab bar, e.g. "+ New job". */
export function Fab({ label, icon = "plus", onPress }: { label: string; icon?: IconName; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => [s.fab, pressed && { backgroundColor: colors.primaryPressed }]}>
      <Icon name={icon} color={colors.white} size={22} strokeWidth={2.6} />
      <Text style={s.fabText}>{label}</Text>
    </Pressable>
  );
}

export function Field({ label, error, onFocus, ...props }: TextInputProps & { label: string; error?: string | null }) {
  const keyboard = useContext(ScreenKeyboard);
  return (
    <View style={s.field}>
      <Text style={s.label}>{label}</Text>
      <TextInput
        placeholderTextColor={colors.muted}
        style={[s.input, props.multiline && s.inputMulti, error ? s.inputError : null]}
        {...props}
        onFocus={(e) => {
          keyboard?.focused();
          onFocus?.(e);
        }}
      />
      {error ? <Text style={s.error}>{error}</Text> : null}
    </View>
  );
}

type ButtonVariant = "primary" | "outline" | "link";

export function Button({ title, onPress, busy, variant = "primary" }: { title: string; onPress: () => void; busy?: boolean; variant?: ButtonVariant }) {
  if (variant === "link") {
    return (
      <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => [s.link, pressed && s.pressed]}>
        <Text style={s.linkText}>{title}</Text>
      </Pressable>
    );
  }
  const outline = variant === "outline";
  return (
    <Pressable
      onPress={busy ? undefined : onPress}
      accessibilityRole="button"
      accessibilityState={{ busy: !!busy, disabled: !!busy }}
      style={({ pressed }) => [s.button, outline && s.buttonOutline, pressed && (outline ? s.pressed : { backgroundColor: colors.primaryPressed }), busy && s.pressed]}
    >
      {busy ? <ActivityIndicator color={outline ? colors.primary : colors.white} /> : <Text style={[s.buttonText, outline && s.buttonOutlineText]}>{title}</Text>}
    </Pressable>
  );
}

/** White rounded box that groups related content. */
export function Card({ children }: { children: ReactNode }) {
  return <View style={s.card}>{children}</View>;
}

/** Card title with an optional small action on the right ("+ थप्नुहोस्"). */
export function CardHeader({ title, action }: { title: string; action?: { label: string; onPress: () => void } }) {
  return (
    <View style={s.cardHeader}>
      <Text style={s.cardTitle} accessibilityRole="header">
        {title}
      </Text>
      {action ? (
        <Pressable onPress={action.onPress} accessibilityRole="button" hitSlop={8} style={({ pressed }) => [s.cardAction, pressed && s.pressed]}>
          <Text style={s.linkText}>{action.label}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/** One line of work or parts: description, small detail, amount on the right. */
export function LineRow({ title, subtitle, amount, onPress }: { title: string; subtitle?: string; amount: string; onPress?: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole={onPress ? "button" : undefined} style={({ pressed }) => [s.lineRow, pressed && onPress && s.pressed]}>
      <View style={{ flex: 1 }}>
        <Text style={s.lineTitle}>{title}</Text>
        {subtitle ? <Text style={s.lineSub}>{subtitle}</Text> : null}
      </View>
      <Text style={s.lineAmount}>{amount}</Text>
    </Pressable>
  );
}

export type StepState = "done" | "current" | "todo";

/** Progress of a job: done steps ticked, the current one ringed. */
export function Stepper({ steps }: { steps: ReadonlyArray<{ label: string; state: StepState }> }) {
  return (
    <View style={s.stepper}>
      {steps.map((st) => (
        <View key={st.label} style={s.step} accessibilityLabel={`${st.label}${st.state === "done" ? " ✓" : ""}`}>
          <View style={[s.stepDot, st.state === "done" && s.stepDone, st.state === "current" && s.stepCurrent]}>
            {st.state === "done" ? <Icon name="check" color={colors.white} size={16} strokeWidth={3} /> : null}
          </View>
          <Text style={[s.stepLabel, st.state === "done" && s.stepLabelDone, st.state === "current" && s.stepLabelCurrent]} numberOfLines={2}>
            {st.label}
          </Text>
        </View>
      ))}
    </View>
  );
}

export type PillTone = "ok" | "warn" | "info" | "muted" | "danger" | "brand";

/** Small rounded label for a status, e.g. "✓ स्वीकृत". */
export function Pill({ label, tone = "muted" }: { label: string; tone?: PillTone }) {
  return (
    <View style={[s.pill, pillBg[tone]]}>
      <Text style={[s.pillText, pillFg[tone]]}>{label}</Text>
    </View>
  );
}

const pillBg = StyleSheet.create({
  ok: { backgroundColor: theme.okBg },
  warn: { backgroundColor: theme.warnBg },
  info: { backgroundColor: theme.infoBg },
  muted: { backgroundColor: theme.line },
  danger: { backgroundColor: theme.dangerBg },
  brand: { backgroundColor: theme.primary },
});
const pillFg = StyleSheet.create({
  ok: { color: theme.ok },
  warn: { color: theme.warn },
  info: { color: theme.info },
  muted: { color: theme.muted },
  danger: { color: theme.danger },
  brand: { color: theme.white },
});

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

/** Two big segments at the top of a screen. */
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
      <Text style={[s.rowText, s.rowLabel, strong && s.rowStrong]}>{label}</Text>
      <Text style={[s.rowText, strong && s.rowStrong]}>{value}</Text>
    </View>
  );
}

export function Check({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <Pressable onPress={() => onChange(!value)} accessibilityRole="checkbox" accessibilityState={{ checked: value }} style={s.check}>
      <View style={[s.box, value && s.boxOn]}>{value ? <Icon name="check" color={colors.white} size={18} strokeWidth={3} /> : null}</View>
      <Text style={s.checkText}>{label}</Text>
    </Pressable>
  );
}

/** Tappable card row: bold title, small subtitle, optional value on the right and a status pill. */
export function Item({ title, subtitle, right, pill, onPress }: { title: string; subtitle?: string; right?: string; pill?: { label: string; tone?: PillTone }; onPress?: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole={onPress ? "button" : undefined} style={({ pressed }) => [s.item, pressed && onPress && s.pressed]}>
      <View style={s.itemTop}>
        <Text style={s.itemTitle} numberOfLines={2}>
          {title}
        </Text>
        {right ? <Text style={s.itemRight}>{right}</Text> : null}
      </View>
      {subtitle ? <Text style={s.itemSub}>{subtitle}</Text> : null}
      {pill ? (
        <View style={s.itemPill}>
          <Pill label={pill.label} tone={pill.tone} />
        </View>
      ) : null}
    </Pressable>
  );
}

/** App mark, name and one line about it (sign-in screens). */
export function BrandHeader({ name, tagline }: { name: string; tagline: string }) {
  return (
    <View style={s.brand}>
      <View style={s.brandMark}>
        <Icon name="jobs" color={colors.white} size={34} strokeWidth={2.2} />
      </View>
      <Text style={s.brandName} accessibilityRole="header">
        {name}
      </Text>
      <Text style={s.brandTagline}>{tagline}</Text>
    </View>
  );
}

/** Shown while the app works from the phone's saved copy. */
function OfflineBar() {
  const { t } = useTranslation();
  const net = useNet();
  const q = useQueue();
  const mins = net.savedAt ? Math.max(0, Math.round((Date.now() - net.savedAt) / 60_000)) : null;
  return (
    <>
      {net.offline ? (
        <View style={s.offline} accessibilityRole="alert">
          <Text style={s.offlineText}>
            {t("offline.banner")}
            {mins !== null ? ` · ${mins < 1 ? t("offline.justNow") : mins < 120 ? t("offline.minutes", { n: mins }) : t("offline.hours", { n: Math.round(mins / 60) })}` : ""}
            {q.pending > 0 ? ` · ${t("sync.pending", { n: q.pending })}` : ""}
          </Text>
        </View>
      ) : q.pending > 0 ? (
        <View style={s.syncing}>
          <Text style={s.syncingText}>{t("sync.sending", { n: q.pending })}</Text>
        </View>
      ) : null}
      {q.failed > 0 ? (
        <Pressable onPress={() => router.push("/sync-issues")} accessibilityRole="button" style={s.failedBar}>
          <Text style={s.failedText}>{t("sync.failed", { n: q.failed })}</Text>
        </Pressable>
      ) : null}
    </>
  );
}

/** Normal readable text (16 px), e.g. the customer's complaint. */
export function Body({ children }: { children: ReactNode }) {
  return <Text style={s.body}>{children}</Text>;
}

export function Heading({ children }: { children: ReactNode }) {
  return (
    <Text style={s.heading} accessibilityRole="header">
      {children}
    </Text>
  );
}

export function Note({ children, tone = "muted" }: { children: ReactNode; tone?: "muted" | "danger" | "ok" | "warn" }) {
  if (tone === "muted") return <Text style={s.note}>{children}</Text>;
  return (
    <View style={[s.noteBox, tone === "danger" ? pillBg.danger : tone === "ok" ? pillBg.ok : pillBg.warn]}>
      <Text style={[s.noteBoxText, tone === "danger" ? pillFg.danger : tone === "ok" ? pillFg.ok : pillFg.warn]}>{children}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1 },
  safe: { flex: 1, backgroundColor: theme.bg },
  bar: { backgroundColor: theme.card, borderBottomWidth: 1, borderBottomColor: theme.border, paddingHorizontal: 12, paddingVertical: 10, flexDirection: "row", alignItems: "center", gap: 8, minHeight: 64 },
  barText: { flex: 1, paddingHorizontal: 4 },
  barSub: { fontFamily: fonts.regular, fontSize: 13, color: theme.muted },
  barTitle: { fontFamily: fonts.bold, fontSize: 21, color: theme.text },
  container: { padding: 16, gap: 12 },
  iconBtn: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: theme.border, backgroundColor: theme.card, alignItems: "center", justifyContent: "center" },
  iconBtnPlain: { borderWidth: 0, backgroundColor: "transparent" },
  pressed: { opacity: 0.75 },
  fab: { position: "absolute", right: 16, bottom: 16, height: 56, paddingHorizontal: 22, borderRadius: 28, backgroundColor: theme.primary, flexDirection: "row", alignItems: "center", gap: 8, elevation: 4 },
  fabText: { fontFamily: fonts.bold, fontSize: 18, color: theme.white },
  field: { gap: 6 },
  label: { fontFamily: fonts.semibold, fontSize: 15, color: theme.text },
  input: { backgroundColor: theme.card, borderWidth: 1.5, borderColor: theme.border, borderRadius: radius.button, paddingHorizontal: 14, paddingVertical: 10, minHeight: 50, fontFamily: fonts.regular, fontSize: 17, color: theme.text },
  inputMulti: { minHeight: 90, textAlignVertical: "top" },
  inputError: { borderColor: theme.danger },
  error: { fontFamily: fonts.regular, fontSize: 14, color: theme.danger },
  button: { backgroundColor: theme.primary, borderRadius: radius.button, minHeight: 52, paddingHorizontal: 16, alignItems: "center", justifyContent: "center" },
  buttonOutline: { backgroundColor: theme.card, borderWidth: 1.5, borderColor: theme.primary },
  buttonText: { fontFamily: fonts.bold, fontSize: 17, color: theme.white },
  buttonOutlineText: { color: theme.primary },
  link: { paddingVertical: 10, alignItems: "center", minHeight: 44, justifyContent: "center" },
  linkText: { fontFamily: fonts.semibold, fontSize: 16, color: theme.primary },
  card: { backgroundColor: theme.card, borderWidth: 1, borderColor: theme.border, borderRadius: radius.card, padding: 14, gap: 8 },
  cardHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 32, gap: 8 },
  cardTitle: { flex: 1, fontFamily: fonts.bold, fontSize: 17, color: theme.text },
  cardAction: { minHeight: 44, justifyContent: "center", paddingLeft: 12 },
  lineRow: { flexDirection: "row", alignItems: "flex-start", gap: 12, paddingVertical: 8, borderTopWidth: 1, borderTopColor: theme.line },
  lineTitle: { fontFamily: fonts.regular, fontSize: 16, color: theme.text },
  lineSub: { fontFamily: fonts.regular, fontSize: 13, color: theme.muted },
  lineAmount: { fontFamily: fonts.bold, fontSize: 16, color: theme.text },
  stepper: { flexDirection: "row" },
  step: { flex: 1, alignItems: "center", gap: 4 },
  stepDot: { width: 28, height: 28, borderRadius: 14, borderWidth: 2, borderColor: "#C5D0CA", backgroundColor: theme.card, alignItems: "center", justifyContent: "center" },
  stepDone: { backgroundColor: theme.primary, borderColor: theme.primary },
  stepCurrent: { borderWidth: 4, borderColor: theme.primary },
  stepLabel: { fontFamily: fonts.regular, fontSize: 13, color: theme.muted, textAlign: "center", lineHeight: lh(13), paddingHorizontal: 2 },
  stepLabelDone: { fontFamily: fonts.semibold, color: theme.primary },
  stepLabelCurrent: { fontFamily: fonts.bold, color: theme.text },
  pill: { alignSelf: "flex-start", borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 2 },
  pillText: { fontFamily: fonts.semibold, fontSize: 13 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { borderWidth: 1.5, borderColor: theme.border, backgroundColor: theme.card, borderRadius: radius.pill, paddingHorizontal: 14, minHeight: 44, justifyContent: "center" },
  chipOn: { backgroundColor: theme.primary, borderColor: theme.primary },
  chipText: { fontFamily: fonts.semibold, fontSize: 15, color: theme.text },
  chipTextOn: { color: theme.white },
  tabs: { flexDirection: "row", borderWidth: 1.5, borderColor: theme.primary, borderRadius: radius.button, overflow: "hidden" },
  tab: { flex: 1, minHeight: 48, alignItems: "center", justifyContent: "center", paddingHorizontal: 6, backgroundColor: theme.card },
  tabOn: { backgroundColor: theme.primary },
  tabText: { fontFamily: fonts.semibold, fontSize: 16, color: theme.primary, textAlign: "center" },
  tabTextOn: { color: theme.white },
  row: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", gap: 12, paddingVertical: 2 },
  rowLabel: { flex: 1 },
  rowText: { fontFamily: fonts.regular, fontSize: 16, color: theme.text },
  rowStrong: { fontFamily: fonts.bold, fontSize: 19 },
  check: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 8, minHeight: 44 },
  box: { width: 28, height: 28, borderRadius: 8, borderWidth: 2, borderColor: theme.border, backgroundColor: theme.card, alignItems: "center", justifyContent: "center" },
  boxOn: { backgroundColor: theme.primary, borderColor: theme.primary },
  checkText: { flex: 1, fontFamily: fonts.regular, fontSize: 16, color: theme.text, lineHeight: lh(16) },
  item: { backgroundColor: theme.card, borderWidth: 1, borderColor: theme.border, borderRadius: radius.card, padding: 14, gap: 4, minHeight: 56 },
  itemTop: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: 8 },
  itemTitle: { flex: 1, fontFamily: fonts.bold, fontSize: 18, color: theme.text },
  itemRight: { fontFamily: fonts.bold, fontSize: 16, color: theme.text },
  itemSub: { fontFamily: fonts.regular, fontSize: 15, color: theme.muted, lineHeight: lh(15) },
  itemPill: { marginTop: 4 },
  heading: { fontFamily: fonts.bold, fontSize: 17, color: theme.text, marginTop: 8 },
  note: { fontFamily: fonts.regular, fontSize: 15, color: theme.muted, lineHeight: lh(15) },
  body: { fontFamily: fonts.regular, fontSize: 16, color: theme.text, lineHeight: lh(16) },
  offline: { backgroundColor: theme.warnBg, paddingHorizontal: 16, paddingVertical: 6 },
  offlineText: { fontFamily: fonts.semibold, fontSize: 13, color: theme.warn },
  syncing: { backgroundColor: theme.infoBg, paddingHorizontal: 16, paddingVertical: 6 },
  syncingText: { fontFamily: fonts.semibold, fontSize: 13, color: theme.info },
  failedBar: { backgroundColor: theme.dangerBg, paddingHorizontal: 16, paddingVertical: 8 },
  failedText: { fontFamily: fonts.semibold, fontSize: 13, color: theme.danger },
  brand: { alignItems: "center", gap: 6, paddingTop: 40, paddingBottom: 12 },
  brandMark: { width: 72, height: 72, borderRadius: 22, backgroundColor: theme.primary, alignItems: "center", justifyContent: "center", marginBottom: 6 },
  brandName: { fontFamily: fonts.bold, fontSize: 30, color: theme.text },
  brandTagline: { fontFamily: fonts.regular, fontSize: 16, color: theme.muted, textAlign: "center", lineHeight: lh(16), paddingHorizontal: 12 },
  noteBox: { borderRadius: radius.button, paddingHorizontal: 12, paddingVertical: 10 },
  noteBoxText: { fontFamily: fonts.semibold, fontSize: 15, lineHeight: lh(15) },
});
