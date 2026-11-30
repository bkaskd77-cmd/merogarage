import { formatNpr, OPEN_STATUSES, toNepaliDigits, type JobStatus } from "@garage/core";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { errorKey } from "../lib/errors";
import { plateText, relTime, uiLang } from "../lib/format";
import { approvalState, callPending, listOpenJobs, prefetchJobs, withPendingJobs, type JobListRow, type ShownJobRow } from "../lib/jobs";
import { useQueue } from "../lib/queue";
import { syncNow } from "../lib/sync";
import { peek, useOnlineAgain } from "../lib/net";
import { duesTotal } from "../lib/payments";
import { remindersDueCount } from "../lib/reminders";
import type { Membership } from "../state/session";
import { Item, Note, Pill, type PillTone } from "../ui/kit";
import { colors, fonts, radius } from "../ui/theme";

/** Open jobs grouped by status (newest first), with the udharo banner on top. */
export function JobsTab({ garage }: { garage: Membership }) {
  const { t, i18n } = useTranslation();
  const lang = uiLang(i18n.language);
  const [rows, setRows] = useState<ShownJobRow[] | null>(null);
  const queue = useQueue();
  const online = useOnlineAgain();
  const [error, setError] = useState<string | null>(null);
  const [dues, setDues] = useState<{ customers: number; due_paisa: number } | null>(null);
  const [remCount, setRemCount] = useState(0);
  const num = (n: number) => (lang === "ne" ? toNepaliDigits(String(n)) : String(n));

  useFocusEffect(
    useCallback(() => {
      let live = true;
      void syncNow();
      void peek<JobListRow[]>(`jobs.open:${garage.orgId}`).then((saved) => live && saved && setRows((cur) => cur ?? withPendingJobs(saved, garage.orgId)));
      duesTotal(garage.orgId)
        .then((d) => live && setDues(d))
        .catch(() => live && setDues(null));
      remindersDueCount(garage.orgId)
        .then((n) => live && setRemCount(n))
        .catch(() => live && setRemCount(0));
      listOpenJobs(garage.orgId)
        .then((r) => {
          if (!live) return;
          setRows(r);
          setError(null);
          void prefetchJobs(r);
        })
        .catch((e) => live && setError(t(errorKey(e))));
      return () => {
        live = false;
      };
      // queue.version: reload when offline changes are made or sent
    }, [garage.orgId, t, queue.version, online]),
  );

  return (
    <>
      {dues && dues.due_paisa > 0 ? (
        <Pressable onPress={() => router.navigate("/dues")} accessibilityRole="button" style={({ pressed }) => [s.due, pressed && { opacity: 0.8 }]}>
          <View>
            <Text style={s.dueLabel}>{t("dues.banner", { n: num(dues.customers) })}</Text>
            <Text style={s.dueAmount}>{formatNpr(dues.due_paisa, lang)}</Text>
          </View>
          <Text style={s.dueLink}>{t("dues.see")}</Text>
        </Pressable>
      ) : null}
      {remCount > 0 ? (
        <Pressable onPress={() => router.push("/reminders")} accessibilityRole="button" style={({ pressed }) => [s.rem, pressed && { opacity: 0.8 }]}>
          <Text style={s.remLabel}>{t("reminders.banner", { n: remCount >= 100 ? `${num(99)}+` : num(remCount) })}</Text>
          <Text style={s.remLink}>{t("dues.see")}</Text>
        </Pressable>
      ) : null}
      {error ? <Note tone="danger">{error}</Note> : null}
      {rows === null && !error ? <ActivityIndicator color={colors.primary} /> : null}
      {rows && rows.length === 0 ? <Note>{t("job.noOpenJobs")}</Note> : null}
      {OPEN_STATUSES.map((status) => {
        const group = (rows ?? []).filter((r) => r.status === status);
        if (group.length === 0) return null;
        return (
          <View key={status} style={s.group}>
            <Pill label={`${t(`job.statuses.${status}`)} · ${num(group.length)}`} tone={GROUP_TONE[status]} />
            {group.map((r) => (
              <Item
                key={r.id}
                title={r.asset ? plateText(r.asset.identifier_key, lang) : r.number > 0 ? `#${num(r.number)}` : t("job.newNo")}
                right={r.total_paisa > 0 ? formatNpr(r.total_paisa, lang) : undefined}
                subtitle={[
                  `${r.number > 0 ? `#${num(r.number)}` : t("job.newNo")} · ${r.customer?.name ?? ""} · ${r.complaint}`,
                  r.promised_at ? t("job.promisedAt", { when: relTime(r.promised_at, t, lang) }) : "",
                ]
                  .filter(Boolean)
                  .join("\n")}
                pill={jobPill(r, t)}
                onPress={() => router.push({ pathname: "/job/[id]", params: { id: r.id } })}
              />
            ))}
          </View>
        );
      })}
    </>
  );
}

const GROUP_TONE: Record<JobStatus, PillTone> = {
  received: "muted",
  working: "brand",
  waiting_parts: "warn",
  ready: "info",
  delivered: "ok",
  cancelled: "danger",
};

/** The one thing the garage should notice about this job right now. */
function jobPill(r: ShownJobRow, t: (k: string) => string): { label: string; tone: PillTone } {
  if (r.pending) return { label: t("job.pillPending"), tone: "warn" };
  if (callPending(r)) return { label: t("job.pillCall"), tone: "danger" };
  const a = approvalState(r);
  if (a === "approved") return { label: t("job.pillApproved"), tone: "ok" };
  if (a === "changed") return { label: t("job.pillChanged"), tone: "danger" };
  if (r.total_paisa > 0) return { label: t("job.pillWaiting"), tone: "warn" };
  return { label: t("job.pillNoEstimate"), tone: "muted" };
}

const s = StyleSheet.create({
  due: { backgroundColor: colors.warnBg, borderRadius: radius.card, paddingHorizontal: 14, paddingVertical: 12, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  dueLabel: { fontFamily: fonts.regular, fontSize: 13, color: colors.warn },
  dueAmount: { fontFamily: fonts.bold, fontSize: 20, color: colors.warn },
  dueLink: { fontFamily: fonts.semibold, fontSize: 15, color: colors.warn },
  group: { gap: 10, marginTop: 4 },
  rem: { backgroundColor: colors.infoBg, borderRadius: radius.card, paddingHorizontal: 14, minHeight: 52, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  remLabel: { fontFamily: fonts.bold, fontSize: 17, color: colors.info },
  remLink: { fontFamily: fonts.semibold, fontSize: 15, color: colors.info },
});
