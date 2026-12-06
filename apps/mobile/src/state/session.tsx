import AsyncStorage from "@react-native-async-storage/async-storage";
import { isAuthRetryableFetchError, type Session } from "@supabase/supabase-js";
import type { Role } from "@garage/core";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { clearCache, readIdentity, rememberIdentity, setCacheOwner } from "../lib/cache";
import { markOffline } from "../lib/net";
import { isNetworkError } from "../lib/offline-core";
import { supabase } from "../lib/supabase";

export type Membership = { orgId: string; orgName: string; role: Role };

type SessionState = {
  loading: boolean;
  session: Session | null;
  /** Signed in earlier on this phone but offline right now (the login refreshes when the internet is back). */
  offlineUserId: string | null;
  memberships: Membership[];
  /** The business the person is working in now (several businesses never mix). */
  currentOrgId: string | null;
  switchBusiness: (orgId: string) => Promise<void>;
  /** Re-read memberships (after login, accepting invites or creating a garage). */
  refresh: () => Promise<void>;
  signOut: () => Promise<void>;
};

const CURRENT_ORG_KEY = "app.currentOrg";
/** A person without a business who chose "I only own a vehicle" opens the owner side (Foundations Part 4). */
export const OWNER_MODE_KEY = "app.ownerMode";

const Ctx = createContext<SessionState | null>(null);

type MemberRow = { org_id: string; role: Role; organizations: { name: string } | null };

async function loadMemberships(userId: string): Promise<Membership[]> {
  // Accept any pending staff invites for this phone number first (no-op if none).
  await supabase.rpc("accept_invites");
  const { data, error } = await supabase
    .from("members")
    .select("org_id, role, organizations(name)")
    .eq("user_id", userId)
    .eq("active", true)
    .returns<MemberRow[]>();
  if (error) throw error;
  return (data ?? []).map((r) => ({ orgId: r.org_id, orgName: r.organizations?.name ?? "", role: r.role }));
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [session, setSession] = useState<Session | null>(null);
  const [memberships, setMemberships] = useState<Membership[]>([]);
  const [offlineUserId, setOfflineUserId] = useState<string | null>(null);
  const [currentOrgId, setCurrentOrgId] = useState<string | null>(null);

  useEffect(() => {
    void AsyncStorage.getItem(CURRENT_ORG_KEY).then((id) => {
      if (id) setCurrentOrgId((cur) => cur ?? id);
    });
  }, []);

  const switchBusiness = useCallback(async (orgId: string) => {
    setCurrentOrgId(orgId);
    await AsyncStorage.setItem(CURRENT_ORG_KEY, orgId);
  }, []);
  const wasOffline = useRef(false);

  /** Open with the garages saved on this phone when the internet is down. */
  const openSaved = useCallback(async (userId: string | null): Promise<boolean> => {
    const saved = await readIdentity();
    if (!saved || (userId && saved.userId !== userId)) return false;
    await setCacheOwner(saved.userId);
    setMemberships(saved.memberships);
    if (!userId) setOfflineUserId(saved.userId);
    wasOffline.current = true;
    markOffline(null);
    return true;
  }, []);

  /** fast: at app start, open with the garages saved on this phone and read the fresh list in the background. */
  const refresh = useCallback(async (opts: { fast?: boolean } = {}) => {
    // A stale login retries for up to 30 s without internet: after 4 s, open with what is saved on the phone
    // and let the login finish in the background.
    const pending = supabase.auth.getSession();
    const first = await Promise.race([pending, new Promise<"slow">((r) => setTimeout(() => r("slow"), 4_000))]);
    if (first === "slow" && (await openSaved(null))) {
      void pending.then(({ data: late }) => {
        if (late.session) {
          setSession(late.session);
          setOfflineUserId(null);
        }
      });
      return;
    }
    const { data, error } = first === "slow" ? await pending : first;
    if (data.session) {
      const userId = data.session.user.id;
      setSession(data.session);
      setOfflineUserId(null);
      if (opts.fast) {
        const saved = await readIdentity();
        if (saved && saved.userId === userId && saved.memberships.length > 0) {
          await setCacheOwner(userId);
          setMemberships(saved.memberships);
          // Fresh list behind the scenes (new invites, role changes, removed from a garage).
          void loadMemberships(userId)
            .then(async (list) => {
              setMemberships(list);
              wasOffline.current = false;
              await rememberIdentity({ userId, memberships: list });
            })
            .catch((e) => {
              if (isNetworkError(e)) markOffline(null);
            });
          return;
        }
      }
      try {
        const list = await loadMemberships(userId);
        setMemberships(list);
        wasOffline.current = false;
        await rememberIdentity({ userId, memberships: list });
      } catch (e) {
        if (!isNetworkError(e) || !(await openSaved(userId))) throw e;
      }
      return;
    }
    // Offline and the login needs refreshing: keep working with what is saved on this phone.
    if (error && isAuthRetryableFetchError(error) && (await openSaved(null))) return;
    setSession(null);
    setMemberships([]);
  }, [openSaved]);

  useEffect(() => {
    refresh({ fast: true })
      .catch(() => setMemberships([]))
      .finally(() => setLoading(false));
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      if (s) {
        setSession(s);
        setOfflineUserId(null);
        // Back online after an offline start: read the garages fresh (outside this callback).
        if (wasOffline.current) setTimeout(() => void refresh().catch(() => undefined), 0);
      } else if (event === "SIGNED_OUT") {
        setSession(null);
        setOfflineUserId(null);
        setMemberships([]);
        void clearCache();
      }
    });
    return () => sub.subscription.unsubscribe();
  }, [refresh]);

  const signOut = useCallback(async () => {
    await clearCache(); // nothing of the garage stays on the phone
    await AsyncStorage.multiRemove([CURRENT_ORG_KEY, OWNER_MODE_KEY]);
    setCurrentOrgId(null);
    await supabase.auth.signOut();
    setOfflineUserId(null);
    setMemberships([]);
  }, []);

  const value = useMemo(
    () => ({ loading, session, offlineUserId, memberships, currentOrgId, switchBusiness, refresh, signOut }),
    [loading, session, offlineUserId, memberships, currentOrgId, switchBusiness, refresh, signOut],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSession(): SessionState {
  const v = useContext(Ctx);
  if (!v) throw new Error("useSession must be used inside SessionProvider");
  return v;
}

/** The business the person is working in now: the one they picked, else their first. */
export function useGarage(): Membership | null {
  const { memberships, currentOrgId } = useSession();
  return memberships.find((m) => m.orgId === currentOrgId) ?? memberships[0] ?? null;
}
