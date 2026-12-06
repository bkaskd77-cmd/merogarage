import { toNepaliDigits } from "@garage/core";
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { errorKey } from "../lib/errors";
import { bsDate, uiLang } from "../lib/format";
import { historyAccess, vehicleHistory, type SharedJob } from "../lib/owner";
import { Button, Card, CardHeader, LineRow, Note } from "../ui/kit";

/**
 * Garage side (Foundations Part 4): the service history the vehicle's owner shares with this garage. Hidden when
 * nothing is shared. Reading it is logged and the owner sees it, so it loads only when someone taps "Show".
 */
export function SharedHistory({ orgId, assetId }: { orgId: string; assetId: string }) {
  const { t, i18n } = useTranslation();
  const lang = uiLang(i18n.language);
  const [until, setUntil] = useState<string | null>(null);
  const [rows, setRows] = useState<SharedJob[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const check = useCallback(async () => {
    try {
      setUntil(await historyAccess(orgId, assetId));
    } catch {
      setUntil(null); // offline or not shared: nothing to show
    }
  }, [orgId, assetId]);
  useEffect(() => {
    void check();
  }, [check]);

  if (!until) return null;
  const num = (n: number) => (lang === "ne" ? toNepaliDigits(String(n)) : String(n));
  const show = async () => {
    setBusy(true);
    setError(null);
    try {
      setRows(await vehicleHistory(orgId, assetId));
    } catch (e) {
      setError(t(errorKey(e)));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <CardHeader title={t("owner.sharedHistory")} />
      <Note>{t("owner.sharedHistoryHelp", { date: bsDate(until, lang) })}</Note>
      {rows === null ? <Button variant="outline" title={t("owner.showHistory")} onPress={() => void show()} busy={busy} /> : null}
      {rows && rows.length === 0 ? <Note>{t("owner.noSharedJobs")}</Note> : null}
      {(rows ?? []).map((r, i) => (
        <LineRow
          key={`${r.garage}-${r.done_at}-${i}`}
          title={`${r.garage} · ${bsDate(r.done_at, lang)}`}
          subtitle={[
            r.odometer_km != null ? t("vehicle.km", { n: num(r.odometer_km) }) : "",
            r.complaint,
            r.work.map((w) => w.description).join(", "),
            r.battery_soh != null ? `SoH ${num(r.battery_soh)}%` : "",
          ]
            .filter(Boolean)
            .join(" · ")}
          amount=""
        />
      ))}
      {error ? <Note tone="danger">{error}</Note> : null}
    </Card>
  );
}
