import { formatNpr, OPEN_STATUSES } from "@garage/core";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator } from "react-native";
import { errorKey } from "../lib/errors";
import { plateText, relTime, uiLang } from "../lib/format";
import { approvalState, callPending, listOpenJobs, type JobListRow } from "../lib/jobs";
import { duesTotal } from "../lib/payments";
import type { Membership } from "../state/session";
import { Button, Heading, Item, Note } from "../ui/kit";

/** Step 3: open jobs grouped by status, newest first. */
export function JobsTab({ garage }: { garage: Membership }) {
  const { t, i18n } = useTranslation();
  const lang = uiLang(i18n.language);
  const [rows, setRows] = useState<JobListRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dues, setDues] = useState<{ customers: number; due_paisa: number } | null>(null);

  useFocusEffect(
    useCallback(() => {
      let live = true;
      duesTotal(garage.orgId)
        .then((d) => live && setDues(d))
        .catch(() => live && setDues(null));
      listOpenJobs(garage.orgId)
        .then((r) => {
          if (!live) return;
          setRows(r);
          setError(null);
        })
        .catch((e) => live && setError(t(errorKey(e))));
      return () => {
        live = false;
      };
    }, [garage.orgId, t]),
  );

  return (
    <>
      <Button title={t("job.newJob")} onPress={() => router.push("/job/new")} />
      {dues && dues.due_paisa > 0 ? (
        <Button
          variant="link"
          title={t("dues.button", { amount: formatNpr(dues.due_paisa, lang), n: dues.customers })}
          onPress={() => router.push("/dues")}
        />
      ) : null}
      {error ? <Note tone="danger">{error}</Note> : null}
      {rows === null && !error ? <ActivityIndicator /> : null}
      {rows && rows.length === 0 ? <Note>{t("job.noOpenJobs")}</Note> : null}
      {OPEN_STATUSES.map((status) => {
        const group = (rows ?? []).filter((r) => r.status === status);
        if (group.length === 0) return null;
        return (
          <GroupBlock key={status} title={`${t(`job.statuses.${status}`)} (${group.length})`}>
            {group.map((r) => {
              const approval = approvalState(r);
              const lines = [
                `${r.customer?.name ?? ""} · ${r.complaint}`,
                [
                  r.total_paisa > 0 ? formatNpr(r.total_paisa, lang) : "",
                  approval === "approved" ? "✓" : approval === "changed" ? "!" : "",
                  callPending(r) ? "☎" : "",
                  r.promised_at ? t("job.promisedAt", { when: relTime(r.promised_at, t, lang) }) : "",
                ]
                  .filter(Boolean)
                  .join(" · "),
              ].filter(Boolean);
              return (
                <Item
                  key={r.id}
                  title={`#${r.number} · ${r.asset ? plateText(r.asset.identifier_key, lang) : ""}`}
                  subtitle={lines.join("\n")}
                  onPress={() => router.push({ pathname: "/job/[id]", params: { id: r.id } })}
                />
              );
            })}
          </GroupBlock>
        );
      })}
    </>
  );
}

function GroupBlock({ title, children }: { title: string; children: ReactNode }) {
  return (
    <>
      <Heading>{title}</Heading>
      {children}
    </>
  );
}
