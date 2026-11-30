import { activeTypes, canRequestVerification, panSchema, toNepaliDigits, type VerificationStatus } from "@garage/core";
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { getBusinessDetails, getBusinessInfo, requestVerification, saveBusinessDetails, type BusinessInfo } from "../lib/business";
import { errorKey } from "../lib/errors";
import { uiLang } from "../lib/format";
import type { Membership } from "../state/session";
import { Button, Card, CardHeader, Check, Field, Note, Pill, type PillTone } from "../ui/kit";

const TONE: Record<VerificationStatus, PillTone> = { unverified: "muted", pending: "warn", verified: "ok", rejected: "danger", suspended: "danger" };

/** Settings: what this business is (types), whether MeroGarage has checked it, and the PAN (owner/manager). */
export function BusinessCard({ garage }: { garage: Membership }) {
  const { t, i18n } = useTranslation();
  const lang = uiLang(i18n.language);
  const isOwner = garage.role === "owner";
  const canSeeDetails = isOwner || garage.role === "manager";
  const [info, setInfo] = useState<BusinessInfo | null>(null);
  const [pan, setPan] = useState("");
  const [vat, setVat] = useState(false);
  const [savedPan, setSavedPan] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setInfo(await getBusinessInfo(garage.orgId));
      if (canSeeDetails) {
        const d = await getBusinessDetails(garage.orgId);
        setSavedPan(d?.pan ?? null);
        setPan(d?.pan ?? "");
        setVat(d?.vat_registered ?? false);
      }
      setError(null);
    } catch (e) {
      setError(t(errorKey(e)));
    }
  }, [garage.orgId, canSeeDetails, t]);

  useEffect(() => {
    void load();
  }, [load]);

  const save = async () => {
    const parsed = panSchema.safeParse(pan);
    if (!parsed.success) {
      setError(t("errors.business.pan"));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await saveBusinessDetails(garage.orgId, { pan: parsed.data, vat_registered: vat });
      await load();
    } catch (e) {
      setError(t(errorKey(e)));
    } finally {
      setBusy(false);
    }
  };

  const askCheck = async () => {
    setBusy(true);
    setError(null);
    try {
      await requestVerification(garage.orgId);
      await load();
    } catch (e) {
      setError(t(errorKey(e)));
    } finally {
      setBusy(false);
    }
  };

  const status = info?.verification ?? "unverified";
  const types = info ? activeTypes(info.types) : [];
  const shownPan = (p: string) => (lang === "ne" ? toNepaliDigits(p) : p);

  return (
    <Card>
      <CardHeader title={t("business.title")} />
      <Pill label={t(`business.status.${status}`)} tone={TONE[status]} />
      <Note>{t("business.statusNote")}</Note>
      {types.length > 0 ? <Note>{`${t("business.types")}: ${types.map((x) => t(`business.type.${x}`)).join(", ")}`}</Note> : null}
      <Note>{t("business.moreTypes")}</Note>

      {isOwner ? (
        <>
          <Field label={t("business.pan")} value={pan} onChangeText={setPan} keyboardType="number-pad" maxLength={11} />
          <Check label={t("business.vat")} value={vat} onChange={setVat} />
          <Button variant="outline" title={t("common.save")} onPress={() => void save()} busy={busy} />
          {savedPan && canRequestVerification(status) ? (
            <Button title={t("business.requestCheck")} onPress={() => void askCheck()} busy={busy} />
          ) : null}
          {!savedPan && canRequestVerification(status) ? <Note>{t("business.panFirst")}</Note> : null}
        </>
      ) : canSeeDetails && savedPan ? (
        <Note>{`${t("business.pan")}: ${shownPan(savedPan)}`}</Note>
      ) : null}
      {error ? <Note tone="danger">{error}</Note> : null}
    </Card>
  );
}
