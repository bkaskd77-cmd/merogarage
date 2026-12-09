import { docNumberLabel, formatBs, formatNpr, formatPlate, isUdharoDays, nepalDateBs, payByPassed, toNepaliDigits, type DocKind } from "@garage/core";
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
  /** Garage depth (optional, so the page also works with an older database): the issued receipt, the customer's
   *  current confirmation of the balance, and the pay-by choices. */
  receipt?: { number: number; fiscal_year: number } | null;
  confirmation?: { amount_paisa: number; pay_by: string; confirmed_at: string } | null;
  pay_days?: number[];
  /** Parts desk (optional, older databases leave it out): the latest expected date of ordered parts, only while the
   *  job waits for parts. No part names or prices. */
  parts_expected_on?: string | null;
  /** Pay before pickup (optional, older databases leave it out): the garage's OWN pay details, only while the job is
   *  ready or delivered with money open, and the customer's latest "I have paid" from the last 30 days. */
  pay_to?: PayTo | null;
  claim?: { amount_paisa: number; method: PayMethod; status: "pending" | "received" | "not_received"; claimed_at: string } | null;
  events: Array<{ kind: "status" | "approval" | "call_request"; status: PublicJob["job"]["status"] | null; at: string }>;
};

export type PayMethod = "esewa" | "khalti" | "bank";
export type PayTo = {
  esewa?: string;
  khalti?: string;
  bank_name?: string;
  bank_account_name?: string;
  bank_account_number?: string;
  note?: string;
};

export type Notice = "approved" | "call" | "changed" | "confirmed" | "claimed" | "amount" | "busy" | "nothing_due" | "error" | null;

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

  const NOTICE_TEXT: Record<Exclude<Notice, null>, string> = {
    approved: s.doneApproved,
    call: s.doneCall,
    changed: s.doneChanged,
    confirmed: s.doneConfirmed,
    claimed: s.doneClaimed,
    amount: s.doneAmount,
    busy: s.doneBusy,
    nothing_due: s.doneNothingDue,
    error: s.doneError,
  };
  const noticeText = notice ? NOTICE_TEXT[notice] : "";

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
    if (j.status === "delivered" && j.delivered_at) action = `<p class="box ok">${e(fill(s.delivered, { when: relTime(j.delivered_at, lang, now) }))}</p>`;
  } else if (j.total_paisa <= 0) {
    action = `<p class="box muted">${e(s.preparing)}</p>`;
  } else {
    if (approvedNow && j.approved_at) action += `<p class="box ok">${e(fill(s.approved, { when: relTime(j.approved_at, lang, now) }))}</p>`;
    if (changed) action += `<p class="box warn">${e(s.changed)}</p>`;
    action += `<form method="post"><input type="hidden" name="version" value="${e(j.estimate_version)}"><input type="hidden" name="lang" value="${lang}">${
      approvedNow ? "" : `<button name="answer" value="approve" class="primary">${e(s.approve)}</button>`
    }<button name="answer" value="call">${e(s.pleaseCall)}</button></form>`;
  }
  if (open && j.call_requested_at && (!j.approved_at || j.call_requested_at > j.approved_at)) {
    action += `<p class="box muted">${e(fill(s.callRequested, { when: relTime(j.call_requested_at, lang, now) }))}</p>`;
  }

  const isReceipt = j.status === "delivered" && j.receipt_no != null;
  const payments = data.payments ?? [];
  const paid = j.paid_paisa ?? 0;
  const balance = j.balance_paisa ?? j.total_paisa - paid;
  const payTo = data.pay_to && (j.status === "ready" || j.status === "delivered") && balance > 0 ? data.pay_to : null;
  const moneyRows =
    payments.length || isReceipt || payTo
      ? `<tr class="sum"><td>${e(s.paid)}</td><td class="r">${money(paid)}</td></tr><tr class="total due"><td>${e(s.balance)}</td><td class="r">${money(Math.max(balance, 0))}</td></tr>`
      : "";
  const paymentList = payments.length
    ? `<h3>${e(s.payments)}</h3><ul class="pay">${payments
        .map((p) => `<li><span>${e(bsDate(p.received_at, lang))} · ${e(s.methods[p.method])}</span><strong>${money(p.amount_paisa)}</strong></li>`)
        .join("")}</ul>${isReceipt && balance <= 0 ? `<p class="box ok">${e(s.fullyPaid)}</p>` : ""}`
    : "";
  const receiptHead =
    isReceipt && j.delivered_at
      ? `<p class="receipt"><strong>${e(fill(s.receiptNo, { n: digits(`R-${j.receipt_no}`) }))}</strong> · ${e(bsDate(j.delivered_at, lang))}</p>`
      : "";

  // Udharo the customer confirms: only on a receipt with a balance, and only when the database offers pay-by choices
  // (the garage owner's own choices since 9 Dec 2026; the database refuses any other day count).
  let confirm = "";
  const payDays = (data.pay_days ?? []).filter(isUdharoDays).slice(0, 3);
  if (isReceipt && balance > 0 && payDays.length) {
    const c = data.confirmation;
    if (c) {
      const payBy = bsDate(c.pay_by, lang);
      confirm = `<p class="box ok">${e(fill(s.confirmedOn, { amount: formatNpr(c.amount_paisa, lang), date: bsDate(c.confirmed_at, lang), payBy }))}</p>`;
      if (payByPassed(c.pay_by, now)) confirm += `<p class="box warn">${e(fill(s.payByPassed, { payBy }))}</p>`;
    } else {
      const receipt = data.receipt ? docNumberLabel("receipt", data.receipt.fiscal_year, data.receipt.number, lang) : "";
      // The template is escaped first; the values are escaped on their own and only <strong> is added.
      const ask = fill(e(receipt ? s.confirmAskReceipt : s.confirmAsk), {
        amount: `<strong>${money(balance)}</strong>`,
        garage: `<strong>${e(data.garage?.name ?? "")}</strong>`,
        n: e(digits(j.number)),
        receipt: e(receipt),
      });
      confirm = `<div class="confirm"><h3>${e(s.confirmTitle)}</h3><p>${ask}</p><p>${e(s.payWithinAsk)}</p><form method="post" class="days"><input type="hidden" name="answer" value="confirm"><input type="hidden" name="amount" value="${e(balance)}"><input type="hidden" name="lang" value="${lang}">${payDays
        .map((d) => `<button name="days" value="${d}">${e(fill(s.days, { n: digits(d) }))}</button>`)
        .join("")}</form><p class="note">${e(s.confirmNote)}</p></div>`;
    }
  }

  // Pay before pickup: the garage's own details, and "I have paid" (a message to the garage, never a payment).
  let pay = "";
  if (payTo) {
    const methods: PayMethod[] = [];
    const rows: string[] = [];
    for (const m of ["esewa", "khalti"] as const) {
      const id = payTo[m];
      if (!id) continue;
      methods.push(m);
      rows.push(`<li><span>${e(s.payMethods[m])}</span><strong>${e(id)}</strong></li>`);
    }
    if (payTo.bank_account_number) {
      methods.push("bank");
      const bank = [payTo.bank_name, payTo.bank_account_name].filter(Boolean).map((x) => e(x)).join(" · ");
      rows.push(`<li><span>${e(s.payMethods.bank)}${bank ? `<br><small>${bank}</small>` : ""}</span><strong>${e(payTo.bank_account_number)}</strong></li>`);
    }
    if (methods.length) {
      const c = data.claim;
      const claimText = (tpl: string) =>
        e(fill(tpl, { amount: formatNpr(c!.amount_paisa, lang), method: s.payMethods[c!.method] ?? "", when: relTime(c!.claimed_at, lang, now) }));
      const pending = c?.status === "pending";
      pay = `<div class="payto"><h3>${e(s.payTitle)}</h3><p>${fill(e(s.payAsk), { amount: `<strong>${money(balance)}</strong>` })}</p><ul class="acc">${rows.join("")}</ul>${
        payTo.note ? `<p class="note">${e(payTo.note)}</p>` : ""
      }<p class="note">${e(s.payDirect)}</p>${
        pending
          ? `<p class="box ok">${claimText(s.claimPending)}</p>`
          : `${c?.status === "not_received" ? `<p class="box warn">${claimText(s.claimNotFound)}</p>` : ""}<p>${e(s.paidAsk)}</p><form method="post"><input type="hidden" name="answer" value="paid"><input type="hidden" name="amount" value="${e(balance)}"><input type="hidden" name="lang" value="${lang}">${methods
              .map((m) => `<button name="method" value="${m}">${e(fill(s.paidBy, { method: s.payMethods[m] }))}</button>`)
              .join("")}</form><p class="note">${e(s.claimNote)}</p>`
      }</div>`;
    }
  }

  const stage = STAGE[j.status];
  const steps =
    stage < 0
      ? ""
      : `<ol class="steps">${STEPS.map((st, i) => {
          const cls = i < stage || (i === stage && j.status === "delivered") ? "done" : i === stage ? "cur" : "";
          return `<li${cls ? ` class="${cls}"` : ""}><span></span>${e(s.steps[st])}</li>`;
        }).join("")}</ol>`;
  const address = data.garage?.address ? [...new Set(data.garage.address.split(", "))].join(", ") : "";

  const body = `
<header>
  <div><h1>${e(data.garage?.name ?? "")}</h1>${address ? `<small>${e(address)}</small>` : ""}</div>
  ${data.garage?.phone ? `<a class="btn" href="tel:${e(data.garage.phone)}" aria-label="${e(s.call)}">${PHONE_ICON}${e(s.callShort)}</a>` : ""}
</header>
<main>
${noticeText ? `<p class="box ok">${e(noticeText)}</p>` : ""}
${data.customer_first_name ? `<p class="hello">${e(fill(s.hello, { name: data.customer_first_name }))}</p>` : ""}
<section>
  <p class="plate">${e(plate)}</p>
  <p class="meta">${e(fill(s.job, { n: digits(j.number) }))} <span class="pill ${STATUS_TONE[j.status]}">${e(s.statuses[j.status])}</span></p>
  ${steps}
  ${j.promised_at && open ? `<p class="meta">${e(fill(s.readyBy, { when: relTime(j.promised_at, lang, now) }))}</p>` : ""}
  ${j.status === "waiting_parts" && data.parts_expected_on ? `<p class="meta">${e(fill(s.partsExpected, { date: bsDate(data.parts_expected_on, lang) }))}</p>` : ""}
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
  ${pay}
  ${confirm}
  ${action}
</section>
${timeline ? `<section><h2>${e(s.timeline)}</h2><ul class="tl">${timeline}</ul></section>` : ""}
<footer><a href="?lang=${otherLang}">${e(s.switchLang)}</a> · ${e(s.footer)}</footer>
</main>`;

  return page(lang, isReceipt ? `${s.receipt} · ${data.garage?.name ?? ""}` : s.title, body);
}

/** What check_document returns for a QR code (never customer data). */
export type PublicDocCheck = {
  garage: string | null;
  kind: DocKind;
  fiscal_year: number;
  number: number;
  issued_at: string;
  status: "issued" | "cancelled";
  cancelled_at: string | null;
  replaced: boolean;
  total_paisa: number;
};

/** /d/<code>: is this paper estimate/receipt genuine, still valid, and is the amount the same? */
export function renderDocCheck(d: PublicDocCheck, lang: Lang): string {
  const s = strings(lang);
  const e = escapeHtml;
  const otherLang: Lang = lang === "ne" ? "en" : "ne";
  const verdict =
    d.status === "cancelled"
      ? `<p class="box danger">${e(fill(s.check.cancelled, { date: d.cancelled_at ? bsDate(d.cancelled_at, lang) : "" }))}</p>`
      : d.replaced
        ? `<p class="box warn">${e(s.check.replaced)}</p>`
        : `<p class="box ok">${e(fill(s.check.genuine, { garage: d.garage ?? "" }))}</p>`;
  const row = (label: string, value: string) => `<tr><td>${e(label)}</td><td class="r">${e(value)}</td></tr>`;
  const body = `
<main>
<section>
  <h1>${e(s.check.title)}</h1>
  ${verdict}
  <table>
    ${row(s.check.garage, d.garage ?? "")}
    ${row(s.check.kind, d.kind === "receipt" ? s.receipt : s.estimate)}
    ${row(s.check.number, docNumberLabel(d.kind, d.fiscal_year, d.number, lang))}
    ${row(s.check.date, bsDate(d.issued_at, lang))}
    <tr class="total"><td>${e(s.check.total)}</td><td class="r">${e(formatNpr(d.total_paisa, lang))}</td></tr>
  </table>
  <p>${e(s.check.compare)}</p>
</section>
<footer>${e(s.check.privacy)}<br><a href="?lang=${otherLang}">${e(s.switchLang)}</a> · ${e(s.footer)}</footer>
</main>`;
  return page(lang, s.check.title, body);
}

export function renderDocNotFound(lang: Lang): string {
  const s = strings(lang);
  return page(lang, s.check.title, `<main><section><h1>${escapeHtml(s.check.title)}</h1><p class="box danger">${escapeHtml(s.check.notFound)}</p></section></main>`);
}

export function renderNotFound(lang: Lang): string {
  const s = strings(lang);
  return page(lang, s.notFoundTitle, `<main><section><h1>${escapeHtml(s.notFoundTitle)}</h1><p>${escapeHtml(s.notFound)}</p></section></main>`);
}

const STEPS = ["received", "working", "ready", "delivered"] as const;
const STAGE: Record<PublicJob["job"]["status"], number> = { received: 0, working: 1, waiting_parts: 1, ready: 2, delivered: 3, cancelled: -1 };
const STATUS_TONE: Record<PublicJob["job"]["status"], string> = {
  received: "muted",
  working: "brand",
  waiting_parts: "warn",
  ready: "info",
  delivered: "ok",
  cancelled: "danger",
};
const PHONE_ICON = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z"/></svg>`;

function page(lang: Lang, title: string, body: string): string {
  return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><meta name="theme-color" content="#0B6E4F"><title>${escapeHtml(title)}</title><style>${CSS}</style></head><body>${body}</body></html>`;
}

/** Design direction A "Workshop Green" (same colours as the app). No web font: the phone's own Devanagari font, so nothing extra loads. */
const CSS = `*{box-sizing:border-box}body{margin:0;font-family:Mukta,"Noto Sans Devanagari",system-ui,sans-serif;color:#17201C;background:#F4F7F5;line-height:1.5}header{background:#fff;border-bottom:1px solid #E1E8E4;padding:14px 16px;display:flex;justify-content:space-between;align-items:center;gap:12px;max-width:100%}header>div{min-width:0}h1{font-size:21px;margin:0;line-height:1.25}header small{color:#55625C;font-size:14px}main{max-width:560px;margin:0 auto;padding:12px 16px 20px}h2{font-size:18px;margin:0 0 8px}h3{font-size:16px;margin:14px 0 4px}section{background:#fff;border:1px solid #E1E8E4;border-radius:14px;padding:14px;margin:12px 0}p{margin:6px 0}.hello{margin:12px 2px 0}.plate{font-size:26px;font-weight:700;margin:0;line-height:1.2}.meta{color:#55625C;font-size:15px}.pill{display:inline-block;border-radius:999px;padding:1px 10px;font-size:13px;font-weight:600;margin-left:4px}.ok{background:#E3F2EA;color:#0B6E4F}.warn{background:#FFF3D6;color:#6B4600}.info{background:#E6F0FA;color:#1F5F99}.brand{background:#0B6E4F;color:#fff}.muted{background:#EEF2F0;color:#3D4A44}.danger{background:#FDECEA;color:#B42318}.steps{display:flex;list-style:none;padding:0;margin:14px 0 8px}.steps li{flex:1;text-align:center;font-size:13px;color:#55625C}.steps span{display:block;width:26px;height:26px;margin:0 auto 4px;border-radius:50%;border:2px solid #C5D0CA;background:#fff}.steps .done{color:#0B6E4F;font-weight:600}.steps .done span{background:#0B6E4F;border-color:#0B6E4F}.steps .done span::after{content:"\\2713";display:block;color:#fff;font-size:14px;line-height:22px}.steps .cur{color:#17201C;font-weight:700}.steps .cur span{border:4px solid #0B6E4F}table{width:100%;border-collapse:collapse}td{padding:8px 0;border-top:1px solid #EEF2F0;vertical-align:top}td small{color:#55625C;font-size:13px}.r{text-align:right;white-space:nowrap;font-weight:600}.sum td{color:#55625C}.total td{font-size:19px;font-weight:700;border-top:2px solid #17201C}.due td{color:#8A3B00;border-top:none;font-size:17px}.receipt{margin:0 0 8px}ul{margin:0;padding:0;list-style:none}.pay li,.tl li{display:flex;justify-content:space-between;gap:8px;padding:6px 0;border-top:1px solid #EEF2F0}.tl li{color:#3D4A44}.box{border-radius:12px;padding:10px 12px;font-weight:600;margin:10px 0}form{display:flex;flex-direction:column;gap:10px;margin-top:12px}button,.btn{font:inherit;font-size:17px;font-weight:700;padding:13px;border-radius:12px;border:1.5px solid #0B6E4F;background:#fff;color:#0B6E4F;text-align:center;text-decoration:none;min-height:48px}.btn{font-size:15px;padding:8px 14px;min-height:44px;border-radius:999px;display:inline-flex;align-items:center;gap:6px;white-space:nowrap}button.primary{background:#0B6E4F;color:#fff}.confirm,.payto{border-top:1px solid #EEF2F0;margin-top:12px}.acc li{display:flex;justify-content:space-between;align-items:center;gap:8px;padding:8px 0;border-top:1px solid #EEF2F0}.acc strong{user-select:all;font-size:17px;word-break:break-all;text-align:right}.days{flex-direction:row;margin-top:6px}.days button{flex:1;padding:13px 4px}.note{color:#55625C;font-size:13px}footer{text-align:center;color:#55625C;font-size:14px;padding:16px 0 8px}footer a{color:#0B6E4F;font-weight:600}`;
