import { payDetailsSchema } from "@garage/core";
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { errorKey } from "../lib/errors";
import { getPayDetails, setPayDetails, type PayDetails } from "../lib/payments";
import { Button, Card, CardHeader, Field, Note, Row } from "../ui/kit";

/**
 * Settings (owner only): where customers can pay this garage before pickup. Shown on the customer's link page while
 * the vehicle is ready or delivered with money open. The money goes straight to the garage; MeroGarage never has it.
 */
export function PayDetailsCard({ orgId }: { orgId: string }) {
  const { t } = useTranslation();
  const [saved, setSaved] = useState<PayDetails | null | undefined>(undefined);
  const [editing, setEditing] = useState(false);
  const [esewa, setEsewa] = useState("");
  const [khalti, setKhalti] = useState("");
  const [bankName, setBankName] = useState("");
  const [accountName, setAccountName] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const d = await getPayDetails(orgId);
      setSaved(d);
      setEsewa(d?.esewa_id ?? "");
      setKhalti(d?.khalti_id ?? "");
      setBankName(d?.bank_name ?? "");
      setAccountName(d?.bank_account_name ?? "");
      setAccountNumber(d?.bank_account_number ?? "");
      setNote(d?.note ?? "");
    } catch (e) {
      setError(t(errorKey(e)));
    }
  }, [orgId, t]);
  useEffect(() => {
    void load();
  }, [load]);

  const save = async () => {
    const parsed = payDetailsSchema.safeParse({ esewa, khalti, bankName, accountName, accountNumber, note });
    if (!parsed.success) return setError(t(`errors.${parsed.error.issues[0]?.message ?? "generic"}`));
    setBusy(true);
    setError(null);
    try {
      await setPayDetails(orgId, parsed.data);
      await load();
      setEditing(false);
    } catch (e) {
      setError(t(errorKey(e)));
    } finally {
      setBusy(false);
    }
  };

  const bank = saved?.bank_account_number ? [saved.bank_name, saved.bank_account_name, saved.bank_account_number].filter(Boolean).join(" · ") : null;
  return (
    <Card>
      <CardHeader title={t("payDetails.title")} />
      <Note>{t("payDetails.intro")}</Note>
      {editing || saved === null ? (
        <>
          <Field label={t("payDetails.esewa")} value={esewa} onChangeText={setEsewa} maxLength={60} autoCapitalize="none" />
          <Field label={t("payDetails.khalti")} value={khalti} onChangeText={setKhalti} maxLength={60} autoCapitalize="none" />
          <Field label={t("payDetails.bankName")} value={bankName} onChangeText={setBankName} maxLength={80} />
          <Field label={t("payDetails.accountName")} value={accountName} onChangeText={setAccountName} maxLength={80} />
          <Field label={t("payDetails.accountNumber")} value={accountNumber} onChangeText={setAccountNumber} maxLength={30} autoCapitalize="characters" />
          <Field label={t("payDetails.note")} value={note} onChangeText={setNote} maxLength={200} placeholder={t("payDetails.notePlaceholder")} />
          <Note>{t("payDetails.direct")}</Note>
          {error ? <Note tone="danger">{error}</Note> : null}
          <Button title={t("common.save")} onPress={() => void save()} busy={busy} />
          {saved ? <Button variant="link" title={t("common.cancel")} onPress={() => (setEditing(false), void load())} /> : null}
        </>
      ) : saved ? (
        <>
          {saved.esewa_id ? <Row label="eSewa" value={saved.esewa_id} /> : null}
          {saved.khalti_id ? <Row label="Khalti" value={saved.khalti_id} /> : null}
          {bank ? <Row label={t("payDetails.bank")} value={bank} /> : null}
          {saved.note ? <Note>{saved.note}</Note> : null}
          <Button variant="outline" title={t("payDetails.edit")} onPress={() => setEditing(true)} />
        </>
      ) : null}
    </Card>
  );
}
