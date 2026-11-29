import { formatBs, formatNpr, formatPlate, nepalDateBs, toNepaliDigits } from "@garage/core";
import { fill, strings, type Lang } from "./strings";

/**
 * The vehicle owner's estimate page as plain HTML: no JavaScript, a few KB, works on any phone.
 * Every value from the database is escaped. Times are shown in Nepal time (UTC+5:45, no DST).
 */

export type PublicJob = {
  garage: { name: string; phone: string; address?: string | null } | null;
  plate: string | null;
  customer_first_name: string | null;
  job: {
    number: number;
    status: "received" | "working" | "waiting_parts" | "ready" | "delivered" | "cancelled";
    complaint: string;
    promised_at: string | null;
    delivered_at: string | null;
    subtotal_paisa: number;
    discount_paisa: number;
    total_paisa: number;
    paid_paisa?: number;
    balance_paisa?: number;
    receipt_no?: number | null;
    estimate_version: number;
    approved_version: number | null;
    approved_at: string | null;
    call_requested_at: string | null;
  };
  lines: Array<{ kind: "labour" | "part" | "other"; description: string; qty: number; unit_price_paisa: number; line_total_paisa: number }>;
  payments?: Array<{ amount_paisa: number; method: "cash" | "qr" | "bank"; received_at: string }>;
  events: Array<{ kind: "status" | "approval" | "call_request"; status: PublicJob["job"]["status"] | null; at: string }>;
};

export type Notice = "approved" | "call" | "changed" | "error" | null;

export function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

const NPT_OFFSET_MS = (5 * 60 + 45) * 60 * 1000;
const nptDay = (ms: number) => Math.floor((ms + NPT_OFFSET_MS) / 86_400_000);

/** "आज १५:३०", "हिजो ०९:०५", "३ दिन अघि", relative to Nepal time. */
export function relTime(iso: string, lang: Lang, now: Date = new Date()): string {
  const s = strings(lang);
  const ms = Date.parse(iso);
  const d = new Date(ms + NPT_OFFSET_MS);
  const digits = (x: string) => (lang === "ne" ? toNepaliDigits(x) : x);
  const time = digits(`${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`);
  const days = nptDay(ms) - nptDay(now.getTime());
  if (days === 0) return fill(s.today, { time });
  if (days === -1) return fill(s.yesterday, { time });
  if (days === 1) return fill(s.tomorrow, { time });
  return fill(days < 0 ? s.daysAgo : s.inDays, { n: digits(String(Math.abs(days))) });
}

const OPEN = new Set(["received", "working", "waiting_parts", "ready"]);

/** Nepali (BS) date of a stored UTC time, e.g. "२०८३ मंसिर १३". */
export function bsDate(iso: string, lang: Lang): string {
  const bs = nepalDateBs(iso);
  return bs ? formatBs(bs, lang) : iso.slice(0, 10);
}

export function renderJobPage(data: PublicJob, lang: Lang, notice: Notice, now: Date = new Date()): string {
  const s = strings(lang);
  const j = data.job;
  const e = escapeHtml;
  const money = (p: number) => e(formatNpr(p, lang));
  const digits = (x: string | number) => (lang === "ne" ? toNepaliDigits(String(x)) : String(x));
  const plate = data.plate ? formatPlate(data.plate, lang) : "";
  const open = OPEN.has(j.status);
  const approvedNow = j.approved_version != null && j.approved_version === j.estimate_version;
  const changed = j.approved_version != null && !approvedNow;
  const otherLang: Lang = lang === "ne" ? "en" : "ne";

  const noticeText =
    notice === "approved" ? s.doneApproved : notice === "call" ? s.doneCall : notice === "changed" ? s.doneChanged : notice === "error" ? s.doneError : "";

  const lines = data.lines
    .map(
      (l) =>
        `<tr><td>${e(l.description)}<br><small>${e(s.kinds[l.kind])} · ${e(digits(l.qty))} × ${money(l.unit_price_paisa)}</small></td><td class="r">${money(l.line_total_paisa)}</td></tr>`,
    )
    .join("");

  const timeline = data.events
    .map((ev) => {
      const label = ev.kind === "status" && ev.status ? s.statuses[ev.status] : ev.kind === "approval" ? s.events.approval : s.events.call_request;
      return `<li>${e(relTime(ev.at, lang, now))} · ${e(label)}</li>`;
    })
    .join("");

  let action = "";
  if (!open) {
    if (j.status === "delivered" && j.delivered_at) action = `<p class="ok">${e(fill(s.delivered, { when: relTime(j.delivered_at, lang, now) }))}</p>`;
  } else if (j.total_paisa <= 0) {
    action = `<p>${e(s.preparing)}</p>`;
  } else {
    if (approvedNow && j.approved_at) action += `<p class="ok">${e(fill(s.approved, { when: relTime(j.approved_at, lang, now) }))}</p>`;
    if (changed) action += `<p class="warn">${e(s.changed)}</p>`;
    action += `<form method="post"><input type="hidden" name="version" value="${e(j.estimate_version)}"><input type="hidden" name="lang" value="${lang}">${
      approvedNow ? "" : `<button name="answer" value="approve" class="primary">${e(s.approve)}</button>`
    }<button name="answer" value="call">${e(s.pleaseCall)}</button></form>`;
  }
  if (open && j.call_requested_at && (!j.approved_at || j.call_requested_at > j.approved_at)) {
    action += `<p>${e(fill(s.callRequested, { when: relTime(j.call_requested_at, lang, now) }))}</p>`;
  }

  const isReceipt = j.status === "delivered" && j.receipt_no != null;
  const payments = data.payments ?? [];
  const paid = j.paid_paisa ?? 0;
  const balance = j.balance_paisa ?? j.total_paisa - paid;
  const moneyRows =
    payments.length || isReceipt
      ? `<tr><td>${e(s.paid)}</td><td class="r">${money(paid)}</td></tr><tr class="total"><td>${e(s.balance)}</td><td class="r">${money(Math.max(balance, 0))}</td></tr>`
      : "";
  const paymentList = payments.length
    ? `<h2>${e(s.payments)}</h2><ul>${payments
        .map((p) => `<li>${e(bsDate(p.received_at, lang))} · ${e(s.methods[p.method])} · ${money(p.amount_paisa)}</li>`)
        .join("")}</ul>${isReceipt && balance <= 0 ? `<p class="ok">${e(s.fullyPaid)}</p>` : ""}`
    : "";
  const receiptHead =
    isReceipt && j.delivered_at
      ? `<p class="receipt"><strong>${e(fill(s.receiptNo, { n: digits(`R-${j.receipt_no}`) }))}</strong> · ${e(bsDate(j.delivered_at, lang))}</p>`
      : "";

  const body = `
<header>
  <div><h1>${e(data.garage?.name ?? "")}</h1>${data.garage?.address ? `<small>${e([...new Set(data.garage.address.split(", "))].join(", "))}</small>` : ""}</div>
  ${data.garage?.phone ? `<a class="btn" href="tel:${e(data.garage.phone)}">${e(s.call)}</a>` : ""}
</header>
${noticeText ? `<p class="notice">${e(noticeText)}</p>` : ""}
${data.customer_first_name ? `<p>${e(fill(s.hello, { name: data.customer_first_name }))}</p>` : ""}
<section>
  <p class="plate">${e(plate)}</p>
  <p><small>${e(fill(s.job, { n: digits(j.number) }))}</small></p>
  <p><strong>${e(s.status)}:</strong> <span class="badge">${e(s.statuses[j.status])}</span></p>
  ${j.promised_at && open ? `<p>${e(fill(s.readyBy, { when: relTime(j.promised_at, lang, now) }))}</p>` : ""}
  <p><strong>${e(s.complaint)}:</strong> ${e(j.complaint)}</p>
</section>
<section>
  <h2>${e(isReceipt ? s.receipt : s.estimate)}</h2>
  ${receiptHead}
  ${data.lines.length ? `<table>${lines}
    <tr class="sum"><td>${e(s.subtotal)}</td><td class="r">${money(j.subtotal_paisa)}</td></tr>
    ${j.discount_paisa > 0 ? `<tr><td>${e(s.discount)}</td><td class="r">- ${money(j.discount_paisa)}</td></tr>` : ""}
    <tr class="total"><td>${e(s.total)}</td><td class="r">${money(j.total_paisa)}</td></tr>
    ${moneyRows}
  </table>` : ""}
  ${paymentList}
  ${action}
</section>
${timeline ? `<section><h2>${e(s.timeline)}</h2><ul>${timeline}</ul></section>` : ""}
<footer><a href="?lang=${otherLang}">${e(s.switchLang)}</a> · ${e(s.footer)}</footer>`;

  return page(lang, isReceipt ? `${s.receipt} · ${data.garage?.name ?? ""}` : s.title, body);
}

export function renderNotFound(lang: Lang): string {
  const s = strings(lang);
  return page(lang, s.notFoundTitle, `<h1>${escapeHtml(s.notFoundTitle)}</h1><p>${escapeHtml(s.notFound)}</p>`);
}

function page(lang: Lang, title: string, body: string): string {
  return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>${escapeHtml(title)}</title><style>${CSS}</style></head><body><main>${body}</main></body></html>`;
}

const CSS = `body{margin:0;font-family:system-ui,"Noto Sans Devanagari",sans-serif;color:#1a1a1a;background:#f5f7f6;line-height:1.5}main{max-width:560px;margin:0 auto;padding:16px}header{display:flex;justify-content:space-between;align-items:center;gap:12px}h1{font-size:22px;margin:8px 0}h2{font-size:18px;margin:4px 0 8px}section{background:#fff;border:1px solid #c9d3cf;border-radius:12px;padding:14px;margin:12px 0}.plate{font-size:24px;font-weight:700;margin:0}.badge{background:#0b6e4f;color:#fff;border-radius:16px;padding:2px 10px}table{width:100%;border-collapse:collapse}td{padding:8px 0;border-bottom:1px solid #e6ece9;vertical-align:top}small{color:#5f6b66}.r{text-align:right;white-space:nowrap}.sum td{border-bottom:none}.total td{font-size:19px;font-weight:700;border-bottom:none}form{display:flex;flex-direction:column;gap:10px;margin-top:12px}button,.btn{font-size:18px;padding:14px;border-radius:12px;border:1.5px solid #0b6e4f;background:#fff;color:#0b6e4f;font-weight:700;text-align:center;text-decoration:none}.btn{font-size:15px;padding:10px 12px;white-space:nowrap}button.primary{background:#0b6e4f;color:#fff}.notice{background:#e7f4ee;border-radius:12px;padding:12px;font-weight:600}.ok{color:#0b6e4f;font-weight:600}.receipt{margin:0 0 8px}.warn{color:#b42318;font-weight:600}ul{padding-left:18px;margin:0}footer{text-align:center;color:#5f6b66;font-size:14px;padding:12px}footer a{color:#0b6e4f}`;
