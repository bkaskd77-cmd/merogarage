/**
 * Calls the two public database functions with the publishable key (safe to use; the database
 * checks the token and returns only the allowed fields). Never use the service-role key here.
 */
export async function callRpc<T>(name: "get_job_by_token" | "respond_to_estimate", args: Record<string, unknown>): Promise<{ data: T | null; error: string | null }> {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return { data: null, error: "not_configured" };
  let res: Response;
  try {
    res = await fetch(`${url}/rest/v1/rpc/${name}`, {
      method: "POST",
      headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify(args),
      cache: "no-store",
      signal: AbortSignal.timeout(8_000), // a hung database call must not hang the page
    });
  } catch {
    return { data: null, error: "network" };
  }
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { message?: string } | null;
    return { data: null, error: body?.message ?? `http_${res.status}` };
  }
  return { data: (await res.json()) as T, error: null };
}
