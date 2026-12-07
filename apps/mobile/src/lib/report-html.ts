import { AGE_BUCKETS, formatBs, formatNpr, nepalDateBs, toNepaliDigits, type AgeBucket } from "@garage/core";

/**
 * The garage report (Garage depth, Part C): what garage_report returns, and the one-page A4 PDF of it.
 * Pure: no React Native here, so it is unit tested. Totals only: the report never holds customer names or
 * phone numbers, so the PDF is safe to send to an accountant. Titled "Report", never "invoice".
 */

export type ServiceStat = { label: string; times: number; amount_paisa: number };
export type AgeRow = { bucket: AgeBucket; jobs: number; customers: number; due_paisa: number; confirmed_paisa: number };

export type GarageReport = {
  from: string;
  to: string;
  money: { total_paisa: number; cash_paisa: number; qr_paisa: number; bank_paisa: number; udharo_collected_paisa: number };
  billed: {
    delivered_jobs: number;
    total_paisa: number;
    discount_paisa: number;
    labour_paisa: number;
    parts_paisa: number;
    other_paisa: number;
    avg_days_to_deliver: number | null;
    new_udharo_paisa: number;
  };
  jobs: { new: number; delivered: number; avg_days_to_deliver: number | null };
  udharo: { new_paisa: number; collected_paisa: number; now: AgeRow[] };
  top_services: { by_count: ServiceStat[]; by_amount: ServiceStat[] };
};

export type ReportLabels = {
  title: string;
  period: string;
  printed: string;
  money: string;
  total: string;
  cash: string;
  qr: string;
  bank: string;
  udharoCollected: string;
  billed: string;
  labour: string;
  parts: string;
  other: string;
  discount: string;
  jobs: string;
  newJobs: string;
  delivered: string;
  avgDays: string;
  /** "{n} days" */
  days: string;
  udharo: string;
  newUdharo: string;
  collected: string;
  udharoNow: string;
  age: Record<AgeBucket, string>;
  ageJobs: string;
  confirmed: string;
  byCount: string;
  byAmount: string;
  service: string;
  times: string;
  amount: string;
  none: string;
  privacy: string;
  footer: string;
};

export type ReportMeta = { garage: string; period: string; printedAt: Date };

const esc = (v: unknown) =>
  String(v ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

/** "2.5 days" / "२.५ दिन"; "–" when no job was delivered. */
export function avgDaysText(n: number | null, lang: "ne" | "en", daysTemplate: string): string {
  if (n == null) return "–";
  const v = Number(n).toFixed(1);
  return daysTemplate.replace("{n}", lang === "ne" ? toNepaliDigits(v) : v);
}

export function reportHtml(r: GarageReport, meta: ReportMeta, lang: "ne" | "en", L: ReportLabels): string {
  const money = (p: number) => esc(formatNpr(p, lang));
  const dig = (x: string | number) => esc(lang === "ne" ? toNepaliDigits(String(x)) : String(x));
  const bs = nepalDateBs(meta.printedAt);
  const printed = bs ? formatBs(bs, lang) : meta.printedAt.toISOString().slice(0, 10);
  const row = (label: string, value: string, cls = "") => `<tr${cls ? ` class="${cls}"` : ""}><td>${esc(label)}</td><td class="n">${value}</td></tr>`;
  const box = (title: string, rows: string) => `<div class="box"><h3>${esc(title)}</h3><table>${rows}</table></div>`;

  const byBucket = new Map(r.udharo.now.map((a) => [a.bucket, a]));
  const ageRows = AGE_BUCKETS.map((b) => {
    const a = byBucket.get(b);
    return `<tr><td>${esc(L.age[b])}</td><td class="n">${dig(a?.jobs ?? 0)}</td><td class="n">${money(a?.due_paisa ?? 0)}</td><td class="n">${money(a?.confirmed_paisa ?? 0)}</td></tr>`;
  }).join("");
  const ageTotal = r.udharo.now.reduce((s, a) => s + a.due_paisa, 0);
  const ageConfirmed = r.udharo.now.reduce((s, a) => s + a.confirmed_paisa, 0);

  const services = (title: string, list: ServiceStat[]) =>
    `<div class="box"><h3>${esc(title)}</h3>${
      list.length
        ? `<table><tr><th>#</th><th>${esc(L.service)}</th><th class="n">${esc(L.times)}</th><th class="n">${esc(L.amount)}</th></tr>${list
            .slice(0, 10)
            .map((s, i) => `<tr><td>${dig(i + 1)}</td><td>${esc(s.label)}</td><td class="n">${dig(s.times)}</td><td class="n">${money(s.amount_paisa)}</td></tr>`)
            .join("")}</table>`
        : `<p class="muted">${esc(L.none)}</p>`
    }</div>`;

  return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><title>${esc(L.title)} · ${esc(meta.period)}</title><style>${CSS}</style></head><body>
<header>
  <div><h1>${esc(meta.garage)}</h1></div>
  <div class="doc"><h2>${esc(L.title)}</h2><div>${esc(L.period)}: <strong>${esc(meta.period)}</strong></div><div>${esc(L.printed)}: ${esc(printed)}</div></div>
</header>
<div class="grid">
${box(
  L.money,
  row(L.total, `<strong>${money(r.money.total_paisa)}</strong>`, "total") +
    row(L.cash, money(r.money.cash_paisa)) +
    row(L.qr, money(r.money.qr_paisa)) +
    row(L.bank, money(r.money.bank_paisa)) +
    row(L.udharoCollected, money(r.money.udharo_collected_paisa)),
)}
${box(
  L.billed,
  row(L.total, `<strong>${money(r.billed.total_paisa)}</strong>`, "total") +
    row(L.labour, money(r.billed.labour_paisa)) +
    row(L.parts, money(r.billed.parts_paisa)) +
    (r.billed.other_paisa > 0 ? row(L.other, money(r.billed.other_paisa)) : "") +
    (r.billed.discount_paisa > 0 ? row(L.discount, `- ${money(r.billed.discount_paisa)}`) : ""),
)}
${box(L.jobs, row(L.newJobs, dig(r.jobs.new)) + row(L.delivered, dig(r.jobs.delivered)) + row(L.avgDays, esc(avgDaysText(r.jobs.avg_days_to_deliver, lang, L.days))))}
${box(L.udharo, row(L.newUdharo, money(r.udharo.new_paisa)) + row(L.collected, money(r.udharo.collected_paisa)))}
</div>
<div class="box wide"><h3>${esc(L.udharoNow)}</h3><table><tr><th></th><th class="n">${esc(L.ageJobs)}</th><th class="n">${esc(L.amount)}</th><th class="n">${esc(L.confirmed)}</th></tr>${ageRows}<tr class="total"><td>${esc(L.total)}</td><td></td><td class="n">${money(ageTotal)}</td><td class="n">${money(ageConfirmed)}</td></tr></table></div>
<div class="grid">
${services(L.byCount, r.top_services.by_count)}
${services(L.byAmount, r.top_services.by_amount)}
</div>
<footer>${esc(L.privacy)}<br>${esc(L.footer)}</footer>
</body></html>`;
}

const CSS = `@page{size:A4;margin:12mm}*{box-sizing:border-box}body{font-family:"Noto Sans Devanagari","Noto Sans",sans-serif;color:#17201C;font-size:10px;line-height:1.3;margin:0}
header{display:flex;justify-content:space-between;gap:16px;border-bottom:2px solid #0B6E4F;padding-bottom:6px;margin-bottom:6px}h1{font-size:19px;margin:0}h2{font-size:17px;margin:0 0 2px;color:#0B6E4F;text-transform:uppercase}.doc{text-align:right}
.grid{display:flex;flex-wrap:wrap;gap:6px}.grid .box{flex:1 1 46%}.box{border:1px solid #E1E8E4;border-radius:6px;padding:5px 7px;margin-bottom:6px}.wide{width:100%}
h3{font-size:11.5px;margin:0 0 2px;color:#0B6E4F}table{width:100%;border-collapse:collapse}th{text-align:left;font-size:9.5px;color:#55625C;border-bottom:1px solid #17201C;padding:2px}td{padding:1.5px 2px;border-bottom:1px solid #EEF2F0;vertical-align:top}.n{text-align:right;white-space:nowrap}
.total td{font-weight:700;border-bottom:1px solid #17201C}.muted{color:#55625C;margin:2px 0}footer{margin-top:4px;font-size:9px;color:#8A968F;text-align:center}`;
