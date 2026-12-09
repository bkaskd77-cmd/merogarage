import { cleanUdharoDays, toAsciiDigits, toNepaliDigits, UDHARO_CHOICES_MAX } from "@garage/core";
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { errorKey } from "../lib/errors";
import { uiLang } from "../lib/format";
import { getUdharoDays, setUdharoDays } from "../lib/payments";
import { Button, Card, CardHeader, Field, Note } from "../ui/kit";

/**
 * Settings (owner only): how long customers may take to pay udharo. The customer picks one of these choices on the
 * receipt link; the database refuses any other number of days.
 */
export function UdharoDaysCard({ orgId }: { orgId: string }) {
  const { t, i18n } = useTranslation();
  const lang = uiLang(i18n.language);
  const num = (n: number) => (lang === "ne" ? toNepaliDigits(String(n)) : String(n));
  const [saved, setSaved] = useState<number[] | null>(null);
  const [editing, setEditing] = useState(false);
  const [fields, setFields] = useState<string[]>(["", "", ""]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const d = await getUdharoDays(orgId);
      setSaved(d);
      setFields(Array.from({ length: UDHARO_CHOICES_MAX }, (_, i) => (d[i] != null ? String(d[i]) : "")));
    } catch (e) {
      setError(t(errorKey(e)));
    }
  }, [orgId, t]);
  useEffect(() => {
    void load();
  }, [load]);

  const save = async () => {
    const typed = fields.map((f) => toAsciiDigits(f).trim()).filter((f) => f !== "");
    const days = typed.every((f) => /^\d{1,3}$/.test(f)) ? cleanUdharoDays(typed.map(Number)) : null;
    if (!days) return setError(t("udharoDays.invalid"));
    setBusy(true);
    setError(null);
    try {
      await setUdharoDays(orgId, days);
      await load();
      setEditing(false);
    } catch (e) {
      const key = errorKey(e);
      setError(t(key === "errors.days_invalid" ? "udharoDays.invalid" : key));
    } finally {
      setBusy(false);
    }
  };

  const shown = saved?.map((d) => t("udharoDays.days", { n: num(d) })).join(" · ") ?? "";
  return (
    <Card>
      <CardHeader title={t("udharoDays.title")} action={editing || !saved ? undefined : { label: t("common.edit"), onPress: () => setEditing(true) }} />
      <Note>{t("udharoDays.intro")}</Note>
      {editing ? (
        <>
          {fields.map((f, i) => (
            <Field
              key={i}
              label={t("udharoDays.choice", { n: num(i + 1) })}
              value={f}
              onChangeText={(v) => setFields((all) => all.map((x, j) => (j === i ? v : x)))}
              keyboardType="number-pad"
              maxLength={3}
            />
          ))}
          <Note>{t("udharoDays.rule")}</Note>
          {error ? <Note tone="danger">{error}</Note> : null}
          <Button title={t("common.save")} onPress={() => void save()} busy={busy} />
          <Button variant="link" title={t("common.cancel")} onPress={() => (setEditing(false), setError(null), void load())} />
        </>
      ) : (
        <>
          {saved ? <Note tone="ok">{t("udharoDays.now", { days: shown })}</Note> : null}
          {error ? <Note tone="danger">{error}</Note> : null}
        </>
      )}
    </Card>
  );
}
