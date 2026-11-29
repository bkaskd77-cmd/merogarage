import { can, customerSchema, formatNpr } from "@garage/core";
import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, Alert, Linking } from "react-native";
import { errorKey } from "../../lib/errors";
import { bsDate, nationalPhone, plateText, uiLang, vehicleLine } from "../../lib/format";
import { customerDueJobs, type CustomerDueJob } from "../../lib/payments";
import {
  archiveCustomer,
  getCustomer,
  hasReminderConsent,
  setReminderConsent,
  updateCustomer,
  type Customer,
} from "../../lib/vehicles";
import { useGarage } from "../../state/session";
import { Button, Card, CardHeader, Check, Field, IconButton, LineRow, Note, Screen } from "../../ui/kit";

export default function CustomerPage() {
  const { t, i18n } = useTranslation();
  const lang = uiLang(i18n.language);
  const { id } = useLocalSearchParams<{ id: string }>();
  const garage = useGarage();
  const [c, setC] = useState<Customer | null | undefined>(undefined);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savingConsent, setSavingConsent] = useState(false);
  const [due, setDue] = useState<CustomerDueJob[]>([]);

  const reload = useCallback(async () => {
    try {
      const [cust, dueJobs] = await Promise.all([getCustomer(id), customerDueJobs(id).catch(() => [])]);
      setDue(dueJobs);
      setC(cust);
    } catch (e) {
      setError(t(errorKey(e)));
      setC(null);
    }
  }, [id, t]);
  useEffect(() => {
    void reload();
  }, [reload]);

  if (c === undefined) return <ActivityIndicator style={{ flex: 1 }} size="large" />;
  if (c === null) {
    return (
      <Screen title={t("customer.title")}>
        <Note tone="danger">{error ?? t("errors.notFound")}</Note>
      </Screen>
    );
  }
  if (editing) {
    return (
      <EditCustomer
        c={c}
        onDone={async () => {
          setEditing(false);
          await reload();
        }}
      />
    );
  }

  const consent = hasReminderConsent(c);
  const toggleConsent = async (next: boolean) => {
    setSavingConsent(true);
    try {
      await setReminderConsent(c.id, next);
      await reload();
    } catch (e) {
      setError(t(errorKey(e)));
    } finally {
      setSavingConsent(false);
    }
  };

  const canArchive = !!garage && can(garage.role, "customer.archive");
  const archive = () => {
    if (c.vehicles.length > 0) return Alert.alert(t("customer.archive"), t("customer.archiveBlocked"));
    Alert.alert(t("customer.archive"), t("customer.archiveConfirm"), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("common.yes"),
        style: "destructive",
        onPress: () => {
          archiveCustomer(c.id)
            .then(() => router.back())
            .catch((e) => setError(t(errorKey(e))));
        },
      },
    ]);
  };

  const dueTotal = due.reduce((sum, j) => sum + j.balance_paisa, 0);

  return (
    <Screen
      title={c.name}
      subtitle={nationalPhone(c.phone)}
      right={<IconButton icon="phone" label={`${t("customer.call")} ${nationalPhone(c.phone)}`} onPress={() => void Linking.openURL(`tel:${c.phone}`)} />}
    >
      {error ? <Note tone="danger">{error}</Note> : null}
      {due.length > 0 ? (
        <Card>
          <CardHeader title={t("dues.customerDue", { amount: formatNpr(dueTotal, lang) })} />
          {due.map((j) => (
            <LineRow
              key={j.id}
              title={`#${j.number}`}
              subtitle={bsDate(j.delivered_at, lang)}
              amount={formatNpr(j.balance_paisa, lang)}
              onPress={() => router.push({ pathname: "/job/[id]", params: { id: j.id } })}
            />
          ))}
        </Card>
      ) : null}
      <Card>
        <CardHeader title={t("customer.vehicles")} />
        {c.vehicles.map((v) => (
          <LineRow
            key={v.id}
            title={plateText(v.identifier_key, lang)}
            subtitle={vehicleLine(v.attributes, t)}
            amount="›"
            onPress={() => router.push({ pathname: "/vehicle/[id]", params: { id: v.id } })}
          />
        ))}
      </Card>
      <Card>
        <CardHeader title={t("customer.reminders")} />
        <Check label={t("customer.consent")} value={consent} onChange={(v) => (savingConsent ? undefined : void toggleConsent(v))} />
        <Note>{t("customer.consentNote")}</Note>
      </Card>
      <Card>
        <CardHeader title={t("customer.title")} action={{ label: t("common.edit"), onPress: () => setEditing(true) }} />
        <Note>{c.notes || nationalPhone(c.phone)}</Note>
      </Card>
      {canArchive ? <Button variant="link" title={t("customer.archive")} onPress={archive} /> : null}
    </Screen>
  );
}

function EditCustomer({ c, onDone }: { c: Customer; onDone: () => void }) {
  const { t } = useTranslation();
  const [name, setName] = useState(c.name);
  const [phone, setPhone] = useState(nationalPhone(c.phone));
  const [notes, setNotes] = useState(c.notes ?? "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function save() {
    const parsed = customerSchema.safeParse({ name, phone, notes: notes.trim() || undefined });
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      const field = issue?.path[0];
      return setError(
        t(field === "phone" ? "errors.phone.invalid" : field === "name" ? `errors.${issue?.message}` : "errors.generic"),
      );
    }
    setBusy(true);
    try {
      await updateCustomer(c.id, { name: parsed.data.name, phone: parsed.data.phone, notes: parsed.data.notes ?? null });
      onDone();
    } catch (e) {
      setError(t(errorKey(e)));
      setBusy(false);
    }
  }

  return (
    <Screen title={t("common.edit")} onBack={onDone}>
      <Field label={t("customer.name")} value={name} onChangeText={setName} maxLength={80} />
      <Field label={t("customer.phone")} value={phone} onChangeText={setPhone} keyboardType="phone-pad" maxLength={16} />
      <Field label={t("common.notes")} value={notes} onChangeText={setNotes} maxLength={500} multiline />
      {error ? <Note tone="danger">{error}</Note> : null}
      <Button title={t("common.save")} onPress={save} busy={busy} />
    </Screen>
  );
}
