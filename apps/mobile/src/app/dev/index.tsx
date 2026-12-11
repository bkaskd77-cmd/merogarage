import { JOB_STATUSES, formatNpr } from "@garage/core";
import { Redirect } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { setLanguage } from "../../i18n";
import { uiLang } from "../../lib/format";
import { Body, Button, Card, CardHeader, Check, Choices, Fab, Field, Heading, Item, LineRow, Note, Pill, Row, Screen, Stepper, Tabs } from "../../ui/kit";

/**
 * Developer-only preview of the shared building blocks with sample data (no sign-in, no database), so layout can be
 * checked in a browser at phone size before the owner tests. Not reachable in a release build.
 */
export default function DevPreview() {
  const { t, i18n } = useTranslation();
  const lang = uiLang(i18n.language);
  const [tab, setTab] = useState<"a" | "b">("a");
  const [source, setSource] = useState<string | undefined>("local_seller");
  const [check, setCheck] = useState(true);
  if (!__DEV__) return <Redirect href="/" />;

  const steps = JOB_STATUSES.filter((s) => s !== "cancelled").map((s, i) => ({
    label: t(`job.statuses.${s}`),
    state: i < 2 ? ("done" as const) : i === 2 ? ("current" as const) : ("todo" as const),
  }));
  return (
    <Screen title={t("udharoDays.title")} subtitle="Preview · 25 Mangsir 2083" fab={<Fab label={t("job.fabNewJob")} onPress={() => {}} />}>
      <Tabs tabs={[{ value: "a", label: "नेपाली" }, { value: "b", label: "English" }]} value={lang === "ne" ? "a" : "b"} onChange={(v) => void setLanguage(v === "a" ? "ne" : "en")} />
      <Card>
        <CardHeader title={t("udharoDays.title")} action={{ label: t("common.edit"), onPress: () => {} }} />
        <Note>{t("udharoDays.intro")}</Note>
        <Note tone="ok">{t("udharoDays.now", { days: "७ दिन · १५ दिन · ३० दिन" })}</Note>
      </Card>
      <Card>
        <CardHeader title={t("deliver.checkTitle")} action={{ label: t("payDetails.edit"), onPress: () => {} }} />
        <Stepper steps={steps} />
        <Note tone="warn">{t("deliver.unbilled", { name: "ब्रेक सु (पछाडि)" })}</Note>
        <Note tone="danger">{t("deliver.noPhoto")}</Note>
        <Body>{t("job.deliveredUdharo", { amount: formatNpr(50000, lang) })}</Body>
      </Card>
      <Card>
        <CardHeader title={t("job.history")} />
        <Row label={t("deliver.notPaid")} value={formatNpr(1250000, lang)} />
        <Row label={t("deliver.restUdharo", { amount: formatNpr(1250000, lang) })} value={formatNpr(123456789, lang)} strong />
        <LineRow title="पूरा सर्भिसिङ (इन्जिन तेल, फिल्टर, ब्रेक जाँच र चेन मिलाउने)" subtitle={`${t("job.sources.genuine_dealer")} · श्री कृष्ण अटो पार्ट्स`} amount={formatNpr(185000, lang)} />
        <Item title="बा ८६ प ४५६७ · हिरो स्प्लेन्डर प्लस" subtitle="राम बहादुर श्रेष्ठ · ९८०१२३४५६७" right={formatNpr(30000, lang)} pill={{ label: t("job.statuses.waiting_parts"), tone: "warn" }} />
        <Pill label={t("job.statuses.ready")} tone="ok" />
      </Card>
      <Card>
        <Heading>{t("job.addLine")}</Heading>
        <Choices label={t("job.partSource")} options={["genuine_dealer", "local_seller", "customer_brought", "used", "unknown"].map((p) => ({ value: p, label: t(`job.sources.${p}`) }))} value={source} onChange={setSource} />
        <Field label={t("job.description")} placeholder="ब्रेक सु" />
        <Field label={t("job.seller")} />
        <Note>{t("job.sellerBookNote")}</Note>
        <Check label={t("settings.mechanicsPay")} value={check} onChange={setCheck} />
        <Field label={t("payDetails.note")} multiline />
        <Field label={t("job.price")} keyboardType="decimal-pad" />
        <Button title={t("common.save")} onPress={() => setTab(tab === "a" ? "b" : "a")} />
        <Button variant="outline" title={t("deliver.udharo")} onPress={() => {}} />
        <Button variant="link" title={t("common.cancel")} onPress={() => {}} />
      </Card>
    </Screen>
  );
}
