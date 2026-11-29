import { Redirect, router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, View } from "react-native";
import { setLanguage } from "../i18n";
import { errorKey } from "../lib/errors";
import { nationalPhone, plateText, uiLang, vehicleLine } from "../lib/format";
import { isConfigured } from "../lib/supabase";
import { PAGE_SIZE, searchVehicles, type VehicleRow } from "../lib/vehicles";
import { useSession, type Membership } from "../state/session";
import { Button, Field, Heading, Item, Note, Screen } from "../ui/kit";

export default function Home() {
  const { t } = useTranslation();
  const { loading, session, memberships } = useSession();

  if (!isConfigured) {
    return (
      <Screen title={t("app.name")}>
        <Note tone="danger">{t("errors.notConfigured")}</Note>
      </Screen>
    );
  }
  if (loading) {
    return (
      <View style={{ flex: 1, justifyContent: "center" }}>
        <ActivityIndicator size="large" />
      </View>
    );
  }
  if (!session) return <Redirect href="/login" />;
  const current = memberships[0];
  if (!current) return <Redirect href="/create-garage" />;
  return <GarageHome garage={current} />;
}

function GarageHome({ garage }: { garage: Membership }) {
  const { t, i18n } = useTranslation();
  const { signOut } = useSession();
  const lang = uiLang(i18n.language);
  const [q, setQ] = useState("");
  const [rows, setRows] = useState<VehicleRow[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const reqId = useRef(0);
  const query = useRef("");

  const load = useCallback(
    async (text: string, offset: number) => {
      const id = ++reqId.current;
      setBusy(true);
      try {
        const page = await searchVehicles(garage.orgId, text, offset);
        if (id !== reqId.current) return; // a newer search started
        setRows((prev) => (offset === 0 ? page : [...prev, ...page]));
        setHasMore(page.length === PAGE_SIZE);
        setError(null);
      } catch (e) {
        if (id === reqId.current) setError(t(errorKey(e)));
      } finally {
        if (id === reqId.current) setBusy(false);
      }
    },
    [garage.orgId, t],
  );

  // Search as you type (short pause so we don't query on every key).
  useEffect(() => {
    query.current = q.trim();
    const h = setTimeout(() => void load(query.current, 0), 300);
    return () => clearTimeout(h);
  }, [q, load]);

  // Refresh when coming back from adding/editing a vehicle.
  useFocusEffect(
    useCallback(() => {
      void load(query.current, 0);
    }, [load]),
  );

  return (
    <Screen title={garage.orgName}>
      <Field label={t("home.search")} value={q} onChangeText={setQ} autoCorrect={false} autoCapitalize="characters" maxLength={60} />
      <Button title={t("home.newVehicle")} onPress={() => router.push("/vehicle/new")} />
      {error ? <Note tone="danger">{error}</Note> : null}
      {q.trim() === "" ? <Heading>{t("home.recent")}</Heading> : null}
      {rows.map((r) => (
        <Item
          key={r.asset_id}
          title={plateText(r.identifier_key, lang)}
          subtitle={[vehicleLine(r.attributes, t), `${r.customer_name} · ${nationalPhone(r.customer_phone)}`].filter(Boolean).join("\n")}
          onPress={() => router.push({ pathname: "/vehicle/[id]", params: { id: r.asset_id } })}
        />
      ))}
      {!busy && rows.length === 0 && !error ? <Note>{t("home.noResults")}</Note> : null}
      {busy ? <ActivityIndicator /> : null}
      {hasMore && !busy ? <Button variant="link" title={t("common.loadMore")} onPress={() => void load(query.current, rows.length)} /> : null}
      <Note>{t("home.role", { role: t(`roles.${garage.role}`) })}</Note>
      <Button
        variant="link"
        title={`${t("common.language")}: ${lang === "ne" ? "English" : "नेपाली"}`}
        onPress={() => setLanguage(lang === "ne" ? "en" : "ne")}
      />
      <Button variant="link" title={t("common.signOut")} onPress={signOut} />
    </Screen>
  );
}
