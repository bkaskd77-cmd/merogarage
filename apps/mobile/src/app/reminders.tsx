import {
  adToBs,
  expiryFromDue,
  formatBs,
  isQuietHours,
  nepalToday,
  reminderGroup,
  reminderMessage,
  smsUrl,
  toNepaliDigits,
  whatsappUrl,
  type ReminderGroup,
  type SendChannel,
} from "@garage/core";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, Alert, Linking, Pressable, StyleSheet, Text, View } from "react-native";
import { errorKey } from "../lib/errors";
import { useOnlineAgain } from "../lib/net";
import { plateText, uiLang } from "../lib/format";
import { getGarageContact, listReminders, markReminder, REMINDERS_PAGE, reminderStats, type ReminderRow } from "../lib/reminders";
import { setReminderConsent } from "../lib/vehicles";
import { useGarage } from "../state/session";
import { Button, Card, Note, Pill, Screen, type PillTone } from "../ui/kit";
import { colors, fonts, lh, radius } from "../ui/theme";

const GROUPS: ReadonlyArray<{ key: ReminderGroup; tone: PillTone }> = [
  { key: "overdue", tone: "danger" },
  { key: "today", tone: "warn" },
  { key: "soon", tone: "info" },
];

/** Today's reminders: tap WhatsApp or SMS, the message is already written; the app then asks "Sent?". */
export default function Reminders() {
  const { t, i18n } = useTranslation();
  const lang = uiLang(i18n.language);
  const garage = useGarage();
  const online = useOnlineAgain();
  const [rows, setRows] = useState<ReminderRow[] | null>(null);
  const [more, setMore] = useState(false);
  const [contact, setContact] = useState<{ name: string; phone: string } | null>(null);
  const [stats, setStats] = useState<{ sent: number; came_back: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const num = (n: number) => (lang === "ne" ? toNepaliDigits(String(n)) : String(n));
  const orgId = garage?.orgId;

  const load = useCallback(async () => {
    if (!orgId) return;
    try {
      const [list, c, st] = await Promise.all([listReminders(orgId), getGarageContact(orgId), reminderStats(orgId)]);
      setRows(list);
      setMore(list.length === REMINDERS_PAGE);
      setContact(c);
      setStats(st);
      setError(null);
    } catch (e) {
      setError(t(errorKey(e)));
    }
  }, [orgId, t]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load, online]),
  );

  const loadMore = async () => {
    if (!orgId || !rows) return;
    try {
      const next = await listReminders(orgId, rows.length);
      setRows([...rows, ...next]);
      setMore(next.length === REMINDERS_PAGE);
    } catch (e) {
      setError(t(errorKey(e)));
    }
  };

  const act = async (r: ReminderRow, action: "sent" | "snooze" | "skip", channel?: SendChannel) => {
    setBusy(r.id);
    setError(null);
    try {
      await markReminder(r.id, action, channel);
      setRows((list) => (list ?? []).filter((x) => x.id !== r.id));
    } catch (e) {
      setError(t(errorKey(e)));
    } finally {
      setBusy(null);
    }
  };

  const send = async (r: ReminderRow, channel: "whatsapp" | "sms") => {
    if (!contact) return;
    if (isQuietHours()) {
      Alert.alert(t("reminders.title"), t("reminders.quiet"));
      return;
    }
    const text = reminderMessage({
      lang,
      kind: r.kind,
      customerName: r.customer_name,
      garageName: contact.name,
      garagePhone: contact.phone,
      plateKey: r.identifier_key,
      dateOn: shownDate(r),
      note: r.note,
    });
    try {
      await Linking.openURL(channel === "whatsapp" ? whatsappUrl(r.customer_phone, text) : smsUrl(r.customer_phone, text));
    } catch {
      setError(t(channel === "whatsapp" ? "reminders.noWhatsapp" : "errors.generic"));
      return;
    }
    Alert.alert(t("reminders.sentQ"), `${r.customer_name} · ${plateText(r.identifier_key, lang)}`, [
      { text: t("reminders.sentNo"), style: "cancel" },
      { text: t("reminders.sentYes"), onPress: () => void act(r, "sent", channel) },
    ]);
  };

  const done = (r: ReminderRow) => {
    if (isQuietHours()) {
      Alert.alert(t("reminders.title"), t("reminders.quiet"));
      return;
    }
    void act(r, "sent", "call");
  };

  const stop = (r: ReminderRow) =>
    Alert.alert(t("reminders.stop"), t("reminders.stopConfirm", { name: r.customer_name }), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("common.yes"),
        style: "destructive",
        onPress: () => {
          setReminderConsent(r.customer_id, false)
            .then(() => setRows((list) => (list ?? []).filter((x) => x.customer_id !== r.customer_id)))
            .catch((e) => setError(t(errorKey(e))));
        },
      },
    ]);

  const today = nepalToday();
  const quiet = isQuietHours();

  return (
    <Screen title={t("reminders.title")} subtitle={t("reminders.freeNote")}>
      {quiet ? <Note tone="warn">{t("reminders.quiet")}</Note> : null}
      {stats && stats.sent > 0 ? <Note tone="ok">{t("reminders.stats", { sent: num(stats.sent), back: num(stats.came_back) })}</Note> : null}
      {error ? <Note tone="danger">{error}</Note> : null}
      {rows === null && !error ? <ActivityIndicator color={colors.primary} /> : null}
      {rows && rows.length === 0 ? <Note>{t("reminders.none")}</Note> : null}
      {GROUPS.map(({ key, tone }) => {
        const group = (rows ?? []).filter((r) => reminderGroup(r.remind_on, today) === key);
        if (group.length === 0) return null;
        return (
          <View key={key} style={s.group}>
            <Pill label={`${t(`reminders.groups.${key}`)} · ${num(group.length)}`} tone={tone} />
            {group.map((r) => {
              const bs = adToBs(shownDate(r));
              return (
                <Card key={r.id}>
                  <Pressable onPress={() => router.push({ pathname: "/vehicle/[id]", params: { id: r.asset_id } })} accessibilityRole="button">
                    <Text style={s.plate}>{plateText(r.identifier_key, lang)}</Text>
                    <Text style={s.sub}>
                      {[r.customer_name, t(`reminders.kinds.${r.kind}`), bs ? formatBs(bs, lang) : ""].filter(Boolean).join(" · ")}
                    </Text>
                    {r.note ? <Text style={s.sub}>{r.note}</Text> : null}
                  </Pressable>
                  <View style={s.sendRow}>
                    <SendButton label={t("reminders.whatsapp")} primary disabled={quiet || busy === r.id} onPress={() => void send(r, "whatsapp")} />
                    <SendButton label={t("reminders.sms")} disabled={quiet || busy === r.id} onPress={() => void send(r, "sms")} />
                  </View>
                  <View style={s.linkRow}>
                    <SmallLink label={t("reminders.done")} disabled={quiet || busy === r.id} onPress={() => done(r)} />
                    <SmallLink label={t("reminders.later")} disabled={busy === r.id} onPress={() => void act(r, "snooze")} />
                    <SmallLink label={t("reminders.skip")} disabled={busy === r.id} onPress={() => void act(r, "skip")} />
                    <SmallLink label={t("reminders.stop")} danger disabled={busy === r.id} onPress={() => stop(r)} />
                  </View>
                </Card>
              );
            })}
          </View>
        );
      })}
      {more ? <Button variant="link" title={t("common.loadMore")} onPress={() => void loadMore()} /> : null}
    </Screen>
  );
}

/** Bluebook/insurance: the date itself (the reminder comes 7 days before). Others: the due date. */
function shownDate(r: ReminderRow): string {
  return r.kind === "bluebook" || r.kind === "insurance" ? expiryFromDue(r.due_on) : r.due_on;
}

function SendButton({ label, primary, disabled, onPress }: { label: string; primary?: boolean; disabled?: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      style={({ pressed }) => [s.send, primary && s.sendPrimary, disabled && s.disabled, pressed && s.pressed]}
    >
      <Text style={[s.sendText, primary && s.sendTextPrimary]}>{label}</Text>
    </Pressable>
  );
}

function SmallLink({ label, danger, disabled, onPress }: { label: string; danger?: boolean; disabled?: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityState={{ disabled }} hitSlop={6} style={({ pressed }) => [s.small, disabled && s.disabled, pressed && s.pressed]}>
      <Text style={[s.smallText, danger && { color: colors.danger }]}>{label}</Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  group: { gap: 10, marginTop: 4 },
  plate: { fontFamily: fonts.bold, fontSize: 19, color: colors.text },
  sub: { fontFamily: fonts.regular, fontSize: 15, color: colors.muted, lineHeight: lh(15) },
  sendRow: { flexDirection: "row", gap: 10, marginTop: 4 },
  send: { flex: 1, minHeight: 48, borderRadius: radius.button, borderWidth: 1.5, borderColor: colors.primary, alignItems: "center", justifyContent: "center", backgroundColor: colors.card },
  sendPrimary: { backgroundColor: colors.primary },
  sendText: { fontFamily: fonts.bold, fontSize: 16, color: colors.primary },
  sendTextPrimary: { color: colors.white },
  linkRow: { flexDirection: "row", flexWrap: "wrap", columnGap: 16, rowGap: 4 },
  small: { minHeight: 40, justifyContent: "center" },
  smallText: { fontFamily: fonts.semibold, fontSize: 15, color: colors.primary },
  disabled: { opacity: 0.4 },
  pressed: { opacity: 0.75 },
});
