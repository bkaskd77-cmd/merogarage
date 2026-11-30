import { renderJobPage, renderNotFound, type Notice, type PublicJob } from "../../../lib/render";
import { callRpc } from "../../../lib/supabase";

/**
 * /e/<token>: the vehicle owner's estimate link.
 * GET shows the page and never changes anything (WhatsApp/Viber link previews only read).
 * POST records Approve / Please call, then redirects back (works without JavaScript).
 */
export const dynamic = "force-dynamic";

const TOKEN = /^[A-Za-z0-9_-]{43}$/;
const HEADERS = {
  "Content-Type": "text/html; charset=utf-8",
  "Cache-Control": "private, no-store",
  "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
};
const NOTICES = new Set(["approved", "call", "changed", "error"]);

type Ctx = { params: Promise<{ token: string }> };

export async function GET(req: Request, { params }: Ctx) {
  const { token } = await params;
  const url = new URL(req.url);
  const lang = url.searchParams.get("lang") === "en" ? "en" : "ne";
  const done = url.searchParams.get("done");
  const notice = (done && NOTICES.has(done) ? done : null) as Notice;
  if (!TOKEN.test(token)) return new Response(renderNotFound(lang), { status: 404, headers: HEADERS });
  const { data } = await callRpc<PublicJob | null>("get_job_by_token", { p_token: token });
  if (!data) return new Response(renderNotFound(lang), { status: 404, headers: HEADERS });
  return new Response(renderJobPage(data, lang, notice), { status: 200, headers: HEADERS });
}

export async function POST(req: Request, { params }: Ctx) {
  const { token } = await params;
  // A broken or non-form body is answered like any other bad request (never a crash page).
  const form = await req.formData().catch(() => new FormData());
  const lang = form.get("lang") === "en" ? "en" : "ne";
  const answer = form.get("answer");
  const version = Number(form.get("version"));
  let done: Exclude<Notice, null> = "error";
  if (TOKEN.test(token) && (answer === "approve" || answer === "call") && Number.isInteger(version)) {
    const { data, error } = await callRpc<string>("respond_to_estimate", { p_token: token, p_version: version, p_answer: answer });
    if (data === "approved" || data === "already_approved") done = "approved";
    else if (data === "call_requested" || data === "call_already_requested") done = "call";
    else if (error?.includes("version_mismatch")) done = "changed";
  }
  const back = new URL(req.url);
  back.search = `?lang=${lang}&done=${done}`;
  return Response.redirect(back.toString(), 303);
}
