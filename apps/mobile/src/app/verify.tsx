import { toAsciiDigits } from "@garage/core";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { errorKey } from "../lib/errors";
import { supabase } from "../lib/supabase";
import { useSession } from "../state/session";
import { Button, Card, Field, Note, Screen } from "../ui/kit";

export default function Verify() {
  const { t } = useTranslation();
  const { phone } = useLocalSearchParams<{ phone: string }>();
  const { refresh } = useSession();
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function confirm() {
    setError(null);
    const token = toAsciiDigits(code).replace(/\D/g, "");
    if (token.length !== 6 || !phone) {
      setError(t("errors.code.invalid"));
      return;
    }
    setBusy(true);
    const { error: err } = await supabase.auth.verifyOtp({ phone, token, type: "sms" });
    if (err) {
      setBusy(false);
      setError(t(errorKey(err)));
      return;
    }
    await refresh().catch(() => undefined);
    setBusy(false);
    router.replace("/");
  }

  return (
    <Screen title={t("verify.title")}>
      <Card>
        <Note>{t("verify.sentTo", { phone })}</Note>
        <Field
          label={t("verify.codeLabel")}
          keyboardType="number-pad"
          autoComplete="sms-otp"
          textContentType="oneTimeCode"
          maxLength={6}
          value={code}
          onChangeText={setCode}
          error={error}
          autoFocus
        />
        <Button title={t("verify.submit")} onPress={confirm} busy={busy} />
      </Card>
      <Button variant="link" title={t("verify.changeNumber")} onPress={() => router.back()} />
    </Screen>
  );
}
