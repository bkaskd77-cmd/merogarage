import { SERVICE_DAY_OPTIONS, toNepaliDigits, type ServiceDays } from "@garage/core";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { Alert } from "react-native";
import { useQueue } from "../../lib/queue";
import { useTranslation } from "react-i18next";
import { setLanguage } from "../../i18n";
import { errorKey } from "../../lib/errors";
import { uiLang } from "../../lib/format";
import { getMechanicsTakePayments, setMechanicsTakePayments } from "../../lib/payments";
import { lastStartMs } from "../../lib/perf";
import { getServiceDays, saveServiceDays } from "../../lib/reminders";
import { BusinessCard } from "../../screens/BusinessCard";
import { PayDetailsCard } from "../../screens/PayDetailsCard";
import { UdharoDaysCard } from "../../screens/UdharoDaysCard";
import { useGarage, useSession } from "../../state/session";
import { Button, Card, CardHeader, Check, Choices, Heading, LineRow, Note, Pill, Row, Screen } from "../../ui/kit";

/** Settings tab: garage and role, owner-only garage settings, language, sign out. */
export default function Settings() {
  const { t, i18n } = useTranslation();
  const lang = uiLang(i18n.language);
  const garage = useGarage();
  const { signOut, memberships, switchBusiness } = useSession();
  const pickBusiness = async (orgId: string) => {
    await switchBusiness(orgId);
    router.navigate("/today");
  };
  const queue = useQueue();
  const confirmSignOut = () => {
    const unsent = queue.pending + queue.failed;
    if (unsent === 0) return void signOut();
    Alert.alert(t("common.signOut"), t("sync.signOutPending", { n: unsent }), [
      { text: t("common.cancel"), style: "cancel" },
      { text: t("common.signOut"), style: "destructive", onPress: () => void signOut() },
    ]);
  };
  const [mechanicsPay, setMechanicsPay] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);
  const isOwner = garage?.role === "owner";
  const canEditReminders = garage?.role === "owner" || garage?.role === "manager";
  const [days, setDays] = useState<ServiceDays | null>(null);
  const [remError, setRemError] = useState<string | null>(null);
  const [startMs, setStartMs] = useState<number | null>(null);
  useEffect(() => {
    void lastStartMs().then(setStartMs);
  }, []);
  const num = (n: number) => (lang === "ne" ? toNepaliDigits(String(n)) : String(n));
  const dayOptions = SERVICE_DAY_OPTIONS.map((d) => ({ value: String(d), label: t("reminders.days", { n: num(d) }) }));

  useEffect(() => {
    if (garage) getServiceDays(garage.orgId).then(setDays).catch((e) => setRemError(t(errorKey(e))));
  }, [garage, t]);

  const changeDays = async (patch: Partial<ServiceDays>) => {
    if (!garage || !days) return;
    setRemError(null);
    try {
      await saveServiceDays(garage.orgId, { ...days, ...patch });
      setDays(await getServiceDays(garage.orgId));
    } catch (e) {
      setRemError(t(errorKey(e)));
    }
  };

  useEffect(() => {
    if (garage && isOwner) getMechanicsTakePayments(garage.orgId).then(setMechanicsPay).catch((e) => setError(t(errorKey(e))));
  }, [garage, isOwner, t]);

  const toggle = async (value: boolean) => {
    if (!garage) return;
    setError(null);
    try {
      await setMechanicsTakePayments(garage.orgId, value);
      setMechanicsPay(await getMechanicsTakePayments(garage.orgId));
    } catch (e) {
      setError(t(errorKey(e)));
    }
  };

  return (
    <Screen title={t("tabs.settings")} back={false}>
      {garage ? (
        <Card>
          <Heading>{garage.orgName}</Heading>
          <Pill label={t(`roles.${garage.role}`)} tone="ok" />
        </Card>
      ) : null}

      {garage && memberships.length > 1 ? (
        <Card>
          <CardHeader title={t("business.switchTitle")} />
          {memberships.map((m) => (
            <LineRow
              key={m.orgId}
              title={m.orgName}
              subtitle={t(`roles.${m.role}`)}
              amount={m.orgId === garage.orgId ? "✓" : t("business.switch")}
              onPress={m.orgId === garage.orgId ? undefined : () => void pickBusiness(m.orgId)}
            />
          ))}
        </Card>
      ) : null}

      {garage && (garage.role === "owner" || garage.role === "manager") ? <BusinessCard garage={garage} /> : null}

      {garage && (garage.role === "owner" || garage.role === "manager" || garage.role === "cashier") ? (
        <Card>
          <Heading>{t("reports.title")}</Heading>
          <Button variant="outline" title={t("reports.open")} onPress={() => router.push("/reports")} />
        </Card>
      ) : null}

      {isOwner ? (
        <Card>
          <Heading>{t("settings.title")}</Heading>
          {mechanicsPay !== null ? <Check label={t("settings.mechanicsPay")} value={mechanicsPay} onChange={(v) => void toggle(v)} /> : null}
          <Note>{t("settings.mechanicsPayNote")}</Note>
          {error ? <Note tone="danger">{error}</Note> : null}
        </Card>
      ) : null}

      {isOwner && garage ? <PayDetailsCard orgId={garage.orgId} /> : null}
      {isOwner && garage ? <UdharoDaysCard orgId={garage.orgId} /> : null}

      <Card>
        <Heading>{t("sellers.title")}</Heading>
        <Note>{t("sellers.settingsNote")}</Note>
        <Button variant="outline" title={t("sellers.open")} onPress={() => router.push("/sellers")} />
      </Card>

      <Card>
        <Heading>{t("reminders.settingsTitle")}</Heading>
        <Button variant="outline" title={t("reminders.open")} onPress={() => router.push("/reminders")} />
        {days && canEditReminders ? (
          <>
            <Choices label={t("reminders.twoWheeler")} options={dayOptions} value={String(days.two_wheeler)} onChange={(v) => void changeDays({ two_wheeler: Number(v) })} />
            <Choices label={t("reminders.car")} options={dayOptions} value={String(days.car)} onChange={(v) => void changeDays({ car: Number(v), other: Number(v) })} />
          </>
        ) : null}
        {days && !canEditReminders ? (
          <>
            <Row label={t("reminders.twoWheeler")} value={t("reminders.days", { n: num(days.two_wheeler) })} />
            <Row label={t("reminders.car")} value={t("reminders.days", { n: num(days.car) })} />
          </>
        ) : null}
        <Note>{t("reminders.settingsNote")}</Note>
        {remError ? <Note tone="danger">{remError}</Note> : null}
      </Card>

      <Card>
        <Heading>{t("common.language")}</Heading>
        <Button variant="outline" title={lang === "ne" ? "English" : "नेपाली"} onPress={() => setLanguage(lang === "ne" ? "en" : "ne")} />
      </Card>

      {startMs !== null ? <Note>{t("settings.startTime", { s: num(Number((startMs / 1000).toFixed(1))) })}</Note> : null}
      <Button variant="outline" title={t("owner.myVehicles")} onPress={() => router.push("/owner/home")} />
      <Button variant="link" title={t("common.signOut")} onPress={confirmSignOut} />
    </Screen>
  );
}
