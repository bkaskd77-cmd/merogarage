import { isUdharoDays } from "@garage/core";
import { renderDocCheck, renderDocNotFound, renderJobPage, renderNotFound, type Notice, type PublicDocCheck, type PublicJob } from "./render";

/**
 * MeroGarage customer link page on Cloudflare Workers (Step 7B; moved from the Next.js app).
 * /e/<token>: GET shows the estimate/receipt and never changes anything (WhatsApp/Viber previews only read);
 * POST records "Approve" / "Please call", or the customer's confirmation of the balance on a receipt
 * ("I will pay within 7 / 15 / 30 days"), or "I have paid by eSewa / Khalti / bank" (a message to the garage, never a
 * payment: the garage checks and records it), and redirects back (works without JavaScript).
 * /d/<code>: the QR check of a locked estimate/receipt (Foundations Part 3): garage, type, number, date, status
 * and total, never customer data. Read only.
 * Only the five public database functions are called, with the public (publishable) key.
 */

export type Env = { SUPABASE_URL?: string; SUPABASE_PUBLISHABLE_KEY?: string };

const TOKEN = /^[A-Za-z0-9_-]{43}$/;
const NOTICES = new Set(["approved", "call", "changed", "confirmed", "claimed", "amount", "busy", "nothing_due", "error"]);
const PAY_METHODS = new Set(["esewa", "khalti", "bank"]);
/** What confirm_balance answers → the notice shown after the redirect. */
const CONFIRM_NOTICE: Record<string, Exclude<Notice, null>> = {
  confirmed: "confirmed",
  already: "confirmed",
  changed: "amount",
  too_many: "busy",
  not_due: "nothing_due",
};
/** What claim_payment answers → the notice shown after the redirect. */
const CLAIM_NOTICE: Record<string, Exclude<Notice, null>> = {
  claimed: "claimed",
  already: "claimed",
  amount: "amount",
  too_many: "busy",
  not_due: "nothing_due",
};

const SECURITY: Record<string, string> = {
  "Referrer-Policy": "no-referrer", // the link token never leaks to other sites
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "X-Robots-Tag": "noindex, nofollow",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
  "Strict-Transport-Security": "max-age=31536000",
};
const HTML: Record<string, string> = {
  ...SECURITY,
  "Content-Type": "text/html; charset=utf-8",
  "Cache-Control": "private, no-store",
  "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
};

const html = (body: string, status = 200) => new Response(body, { status, headers: HTML });

const HOME = `<!doctype html><html lang="ne"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>MeroGarage</title></head><body style="font-family:system-ui,sans-serif;margin:24px"><h1>मेरो ग्यारेज · MeroGarage</h1><p>Software for vehicle workshops in Nepal.</p></body></html>`;

/** Calls one of the five public database functions. Never the service-role key. */
export async function callRpc<T>(
  env: Env,
  name: "get_job_by_token" | "respond_to_estimate" | "confirm_balance" | "claim_payment" | "check_document",
  args: Record<string, unknown>,
): Promise<{ data: T | null; error: string | null }> {
  if (!env.SUPABASE_URL || !env.SUPABASE_PUBLISHABLE_KEY) return { data: null, error: "not_configured" };
  let res: Response;
  try {
    res = await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/${name}`, {
      method: "POST",
      headers: { apikey: env.SUPABASE_PUBLISHABLE_KEY, Authorization: `Bearer ${env.SUPABASE_PUBLISHABLE_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify(args),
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

export async function handle(req: Request, env: Env): Promise<Response> {
  const url = new URL(req.url);
  if (url.pathname === "/" && (req.method === "GET" || req.method === "HEAD")) return html(HOME);
  const d = /^\/d\/([^/]+)\/?$/.exec(url.pathname);
  if (d) {
    if (req.method !== "GET" && req.method !== "HEAD") return new Response("Method not allowed", { status: 405, headers: { ...SECURITY, Allow: "GET, HEAD" } });
    const lang = url.searchParams.get("lang") === "en" ? "en" : "ne";
    if (!TOKEN.test(d[1]!)) return html(renderDocNotFound(lang), 404);
    const { data } = await callRpc<PublicDocCheck | null>(env, "check_document", { p_token: d[1] });
    return data ? html(renderDocCheck(data, lang)) : html(renderDocNotFound(lang), 404);
  }
  const m = /^\/e\/([^/]+)\/?$/.exec(url.pathname);
  if (!m) return html(renderNotFound("ne"), 404);
  const token = m[1]!;

  if (req.method === "GET" || req.method === "HEAD") {
    const lang = url.searchParams.get("lang") === "en" ? "en" : "ne";
    const done = url.searchParams.get("done");
    const notice = (done && NOTICES.has(done) ? done : null) as Notice;
    if (!TOKEN.test(token)) return html(renderNotFound(lang), 404);
    const { data } = await callRpc<PublicJob | null>(env, "get_job_by_token", { p_token: token });
    if (!data) return html(renderNotFound(lang), 404);
    return html(renderJobPage(data, lang, notice));
  }

  if (req.method === "POST") {
    // A broken or non-form body is answered like any other bad request (never a crash page).
    const form = await req.formData().catch(() => new FormData());
    const lang = form.get("lang") === "en" ? "en" : "ne";
    const answer = form.get("answer");
    const version = Number(form.get("version"));
    let done: Exclude<Notice, null> = "error";
    if (answer === "confirm") {
      const days = Number(form.get("days"));
      const amount = Number(form.get("amount"));
      if (TOKEN.test(token) && isUdharoDays(days) && Number.isSafeInteger(amount) && amount > 0) {
        const { data } = await callRpc<string>(env, "confirm_balance", { p_token: token, p_amount_paisa: amount, p_days: days });
        done = (data && CONFIRM_NOTICE[data]) || "error";
      }
    } else if (answer === "paid") {
      const method = form.get("method");
      const amount = Number(form.get("amount"));
      if (TOKEN.test(token) && typeof method === "string" && PAY_METHODS.has(method) && Number.isSafeInteger(amount) && amount > 0) {
        const { data } = await callRpc<string>(env, "claim_payment", { p_token: token, p_amount_paisa: amount, p_method: method });
        done = (data && CLAIM_NOTICE[data]) || "error";
      }
    } else if (TOKEN.test(token) && (answer === "approve" || answer === "call") && Number.isInteger(version)) {
      const { data, error } = await callRpc<string>(env, "respond_to_estimate", { p_token: token, p_version: version, p_answer: answer });
      if (data === "approved" || data === "already_approved") done = "approved";
      else if (data === "call_requested" || data === "call_already_requested") done = "call";
      else if (error?.includes("version_mismatch")) done = "changed";
    }
    const back = new URL(req.url);
    back.search = `?lang=${lang}&done=${done}`;
    return new Response(null, { status: 303, headers: { ...SECURITY, Location: back.toString(), "Cache-Control": "no-store" } });
  }

  return new Response("Method not allowed", { status: 405, headers: { ...SECURITY, Allow: "GET, HEAD, POST" } });
}

export default {
  fetch(request: Request, env: Env): Promise<Response> {
    return handle(request, env);
  },
};
