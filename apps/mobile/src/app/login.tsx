import { parseNepalMobile } from "@garage/core";
import { router } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { errorKey } from "../lib/errors";
import { supabase } from "../lib/supabase";
import { BrandHeader, Button, Card, CardHeader, Field, Note, Screen } from "../ui/kit";

export default function Login() {
  const { t } = useTranslation();
  const [phone, setPhone] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function send() {
    setError(null);
    const parsed = parseNepalMobile(phone);
    if (!parsed.ok) {
      setError(t(parsed.reason === "empty" ? "errors.phone.required" : "errors.phone.invalid"));
      return;
    }
    setBusy(true);
    const { error: err } = await supabase.auth.signInWithOtp({ phone: parsed.e164 });
    setBusy(false);
    if (err) {
      setError(t(errorKey(err)));
      return;
    }
    router.push({ pathname: "/verify", params: { phone: parsed.e164 } });
  }

  return (
    <Screen back={false}>
      <BrandHeader name={t("app.name")} tagline={t("app.tagline")} />
      <Card>
        <CardHeader title={t("login.title")} />
        <Field
          label={t("login.phoneLabel")}
          placeholder={t("login.phonePlaceholder")}
          keyboardType="phone-pad"
          autoComplete="tel"
          maxLength={16}
          value={phone}
          onChangeText={setPhone}
          error={error}
        />
        <Button title={t("login.send")} onPress={send} busy={busy} />
        <Note>{t("login.hint")}</Note>
      </Card>
    </Screen>
  );
}
