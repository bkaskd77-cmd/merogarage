import { canSeeCosts, formatNpr, partSellerSchema, toNepaliDigits, udharoAgeDays } from "@garage/core";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator } from "react-native";
import { errorKey } from "../lib/errors";
import { bsDate, nationalPhone, uiLang } from "../lib/format";
import { useOnlineAgain } from "../lib/net";
import { saveSeller } from "../lib/parts";
import { listSellerBook, listSellerDues, SELLER_DUES_PAGE, sellerDuesTotal, type SellerDue, type SellerFull } from "../lib/purchases";
import { useGarage } from "../state/session";
import { Button, Card, CardHeader, Field, LineRow, Note, Row, Screen } from "../ui/kit";

/**
 * Parts desk, Part B1 (Settings → Parts sellers; Today → "You owe sellers"): the garage's seller book. Owner, manager
 * and cashier also see what the garage owes each seller, oldest first. Tap a seller for their page.
 */
export default function Sellers() {
  const { t, i18n } = useTranslation();
  const lang = uiLang(i18n.language);
  const garage = useGarage();
  const online = useOnlineAgain();
  const costs = !!garage && canSeeCosts(garage.role);
  const [book, setBook] = useState<SellerFull[] | null>(null);
  const [dues, setDues] = useState<SellerDue[]>([]);
  const [total, setTotal] = useState<{ sellers: number; due_paisa: number } | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [q, setQ] = useState("");
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const num = (n: number) => (lang === "ne" ? toNepaliDigits(String(n)) : String(n));

  const load = useCallback(
    async (offset: number) => {
      if (!garage) return;
      try {
        if (offset === 0) setBook(await listSellerBook(garage.orgId));
        if (costs) {
          const page = await listSellerDues(garage.orgId, offset);
          setDues((prev) => (offset === 0 ? page : [...prev, ...page]));
          setHasMore(page.length === SELLER_DUES_PAGE);
          if (offset === 0) setTotal(await sellerDuesTotal(garage.orgId));
        }
        setError(null);
      } catch (e) {
        setError(t(errorKey(e)));
      }
    },
    [garage, costs, t],
  );
  useFocusEffect(
    useCallback(() => {
      void load(0);
    }, [load, online]),
  );

  const open = (id: string) => router.push({ pathname: "/seller/[id]", params: { id } });
  if (adding && garage) {
    return (
      <AddSeller
        orgId={garage.orgId}
        onDone={(id) => {
          setAdding(false);
          if (id) open(id);
        }}
      />
    );
  }

  const query = q.trim().toLowerCase();
  const shown = (book ?? []).filter(
    (s) => !query || s.name.toLowerCase().includes(query) || (s.area ?? "").toLowerCase().includes(query) || (s.phone ?? "").includes(query),
  );

  return (
    <Screen title={t("sellers.title")}>
      {error ? <Note tone="danger">{error}</Note> : null}
      {book === null && !error ? <ActivityIndicator /> : null}
      {costs && total && total.due_paisa > 0 ? (
        <Card>
          <CardHeader title={t("sellers.youOwe", { n: num(total.sellers) })} />
          <Row label={t("sellers.total")} value={formatNpr(total.due_paisa, lang)} strong />
          {dues.map((d) => (
            <LineRow
              key={d.seller_id}
              title={d.name}
              subtitle={t("sellers.since", { date: bsDate(d.oldest_unpaid_on, lang), days: num(udharoAgeDays(d.oldest_unpaid_on)) })}
              amount={formatNpr(d.due_paisa, lang)}
              onPress={() => open(d.seller_id)}
            />
          ))}
          {hasMore ? <Button variant="link" title={t("common.loadMore")} onPress={() => void load(dues.length)} /> : null}
        </Card>
      ) : null}
      {book ? (
        <Card>
          <CardHeader title={t("sellers.all")} action={{ label: t("sellers.add"), onPress: () => setAdding(true) }} />
          {book.length > 8 ? <Field label={t("sellers.search")} value={q} onChangeText={setQ} maxLength={40} /> : null}
          {book.length === 0 ? <Note>{t("sellers.none")}</Note> : null}
          {shown.map((s) => (
            <LineRow
              key={s.id}
              title={s.name}
              subtitle={[s.phone ? nationalPhone(s.phone) : "", s.area ?? "", s.sells.map((k) => t(`sellers.kinds.${k}`)).join(", ")].filter(Boolean).join(" · ")}
              amount="›"
              onPress={() => open(s.id)}
            />
          ))}
        </Card>
      ) : null}
    </Screen>
  );
}

/** A new seller: name and (optional) mobile. The same name opens the seller you already have. */
function AddSeller({ orgId, onDone }: { orgId: string; onDone: (id?: string) => void }) {
  const { t } = useTranslation();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    const parsed = partSellerSchema.safeParse({ name, phone });
    if (!parsed.success) return setError(t(`errors.${parsed.error.issues[0]?.message ?? "generic"}`));
    setBusy(true);
    setError(null);
    try {
      onDone(await saveSeller(orgId, parsed.data));
    } catch (e) {
      setError(t(errorKey(e)));
      setBusy(false);
    }
  };

  return (
    <Screen title={t("sellers.add")} onBack={() => onDone()}>
      <Field label={t("parts.sellerName")} value={name} onChangeText={setName} maxLength={80} autoFocus />
      <Field label={t("parts.sellerPhone")} value={phone} onChangeText={setPhone} keyboardType="phone-pad" maxLength={14} />
      {error ? <Note tone="danger">{error}</Note> : null}
      <Button title={t("common.save")} onPress={() => void save()} busy={busy} />
      <Button variant="link" title={t("common.cancel")} onPress={() => onDone()} />
    </Screen>
  );
}
