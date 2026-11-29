import type { Session } from "@supabase/supabase-js";
import type { Role } from "@garage/core";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { supabase } from "../lib/supabase";

export type Membership = { orgId: string; orgName: string; role: Role };

type SessionState = {
  loading: boolean;
  session: Session | null;
  memberships: Membership[];
  /** Re-read memberships (after login, accepting invites or creating a garage). */
  refresh: () => Promise<void>;
  signOut: () => Promise<void>;
};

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

  const refresh = useCallback(async () => {
    const { data } = await supabase.auth.getSession();
    setSession(data.session);
    setMemberships(data.session ? await loadMemberships(data.session.user.id) : []);
  }, []);

  useEffect(() => {
    refresh()
      .catch(() => setMemberships([]))
      .finally(() => setLoading(false));
    const { data: sub } = supabase.auth.onAuthStateChange((_event, s) => {
      setSession(s);
      if (!s) setMemberships([]);
    });
    return () => sub.subscription.unsubscribe();
  }, [refresh]);

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
    setMemberships([]);
  }, []);

  const value = useMemo(() => ({ loading, session, memberships, refresh, signOut }), [loading, session, memberships, refresh, signOut]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSession(): SessionState {
  const v = useContext(Ctx);
  if (!v) throw new Error("useSession must be used inside SessionProvider");
  return v;
}

/** The garage the user is working in (first membership for now; a garage switcher comes later). */
export function useGarage(): Membership | null {
  return useSession().memberships[0] ?? null;
}
