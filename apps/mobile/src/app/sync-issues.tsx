import { useTranslation } from "react-i18next";
import { Alert } from "react-native";
import { plateText, uiLang } from "../lib/format";
import { queueItems, removeItems, retryFailed, useQueue } from "../lib/queue";
import { syncNow } from "../lib/sync";
import { dependentSeqs, type QueueItem } from "../lib/sync-core";
import { Button, Card, LineRow, Note, Screen } from "../ui/kit";

/** Changes the server did not accept: the reason, then send again or remove. Nothing is dropped silently. */
export default function SyncIssues() {
  const { t, i18n } = useTranslation();
  const lang = uiLang(i18n.language);
  const q = useQueue();
  const failed = q.items.filter((i) => i.status === "failed");

  const title = (i: QueueItem): string => {
    switch (i.kind) {
      case "vehicle.add":
        return t("sync.kindVehicle", { plate: plateText(i.payload.plateKey, lang) });
      case "job.create":
        return t("sync.kindJob", { plate: plateText(i.payload.plateKey, lang), complaint: i.payload.complaint });
      case "line.add":
        return t("sync.kindLine", { description: i.payload.description });
      case "job.status":
        return t("sync.kindStatus", { status: t(`job.statuses.${i.payload.to}`) });
    }
  };

  const discard = (i: QueueItem) =>
    Alert.alert(t("sync.discard"), t("sync.discardConfirm"), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("common.yes"),
        style: "destructive",
        onPress: () => void removeItems([i.seq, ...dependentSeqs(queueItems(), i, { anyStatus: true })]),
      },
    ]);

  const retry = async () => {
    await retryFailed();
    await syncNow();
  };

  return (
    <Screen title={t("sync.issuesTitle")}>
      {failed.length === 0 ? <Note tone="ok">{t("sync.none")}</Note> : <Note>{t("sync.issuesNote")}</Note>}
      {failed.length > 0 ? (
        <Card>
          {failed.map((i) => (
            <LineRow key={i.seq} title={title(i)} subtitle={t(i.error ?? "errors.generic")} amount={t("sync.discard")} onPress={() => discard(i)} />
          ))}
        </Card>
      ) : null}
      {failed.length > 0 ? <Button title={t("sync.retryAll")} onPress={() => void retry()} /> : null}
    </Screen>
  );
}
