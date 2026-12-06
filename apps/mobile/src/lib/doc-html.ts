import { docNumberLabel, formatBs, formatNpr, nepalDateBs, toNepaliDigits, type DocKind, type DocSnapshot, type DocStatus } from "@garage/core";
import qrcode from "qrcode-generator";

/**
 * The printable estimate / receipt (Foundations Part 3B), as HTML for the phone's PDF printer. Pure: no React
 * Native here, so it is unit tested. Built only from the frozen copy, so the PDF always shows what was issued.
 * Wording: "Estimate" / "Receipt", never "Tax Invoice" (rule 5). Font: the phone's own Noto Sans Devanagari.
 */

export type PdfDoc = { kind: DocKind; fiscal_year: number; number: number; issued_at: string; status: DocStatus; snapshot: DocSnapshot };

export type PdfLabels = {
  title: Record<DocKind, string>;
  number: string;
  date: string;
  customer: string;
  vehicle: string;
  job: string;
  item: string;
  qty: string;
  rate: string;
  amount: string;
  subtotal: string;
  discount: string;
  total: string;
  pan: string;
  scan: string;
  cancelled: string;
  footer: string;
};

const esc = (v: unknown) =>
  String(v ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

/** QR code as an SVG tag (the check page link). */
export function qrSvg(text: string): string {
  const q = qrcode(0, "M");
  q.addData(text);
  q.make();
  return q.createSvgTag({ cellSize: 3, margin: 0, scalable: true });
}

export function docHtml(doc: PdfDoc, lang: "ne" | "en", L: PdfLabels, checkUrl: string | null): string {
  const s = doc.snapshot;
  const money = (p: number) => esc(formatNpr(p, lang));
  const dig = (x: string | number) => esc(lang === "ne" ? toNepaliDigits(String(x)) : String(x));
  const bs = nepalDateBs(doc.issued_at);
  const date = bs ? formatBs(bs, lang) : doc.issued_at.slice(0, 10);
  const vehicle = s.vehicle ? [s.vehicle.plate, s.vehicle.make, s.vehicle.model].filter(Boolean).join(" · ") : "";

  const rows = s.lines
    .map(
      (l) =>
        `<tr><td>${esc(l.description)}</td><td class="n">${dig(l.qty)}</td><td class="n">${money(l.unit_price_paisa)}</td><td class="n">${money(l.line_total_paisa)}</td></tr>`,
    )
    .join("");

  const qr = checkUrl
    ? `<div class="qr">${qrSvg(checkUrl)}<div class="scan">${esc(L.scan)}</div><div class="url">${esc(checkUrl)}</div></div>`
    : "";

  return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><title>${esc(L.title[doc.kind])} ${esc(docNumberLabel(doc.kind, doc.fiscal_year, doc.number))}</title><style>${CSS}</style></head><body>
${doc.status === "cancelled" ? `<div class="void">${esc(L.cancelled)}</div>` : ""}
<header>
  <div>
    <h1>${esc(s.garage.name)}</h1>
    ${s.garage.address ? `<div>${esc(s.garage.address)}</div>` : ""}
    <div>${esc(s.garage.phone.replace(/^\+977/, ""))}</div>
    ${s.garage.pan ? `<div>${esc(L.pan)}: ${dig(s.garage.pan)}</div>` : ""}
  </div>
  <div class="doc">
    <h2>${esc(L.title[doc.kind])}</h2>
    <div>${esc(L.number)}: <strong>${esc(docNumberLabel(doc.kind, doc.fiscal_year, doc.number, lang))}</strong></div>
    <div>${esc(L.date)}: ${esc(date)}</div>
    <div>${esc(L.job)}: ${dig(s.job.number)}</div>
  </div>
</header>
<section class="who">
  ${s.customer ? `<div><span>${esc(L.customer)}</span>${esc(s.customer.name)} · ${esc(s.customer.phone.replace(/^\+977/, ""))}</div>` : ""}
  ${vehicle ? `<div><span>${esc(L.vehicle)}</span>${esc(vehicle)}</div>` : ""}
</section>
<table>
  <thead><tr><th>${esc(L.item)}</th><th class="n">${esc(L.qty)}</th><th class="n">${esc(L.rate)}</th><th class="n">${esc(L.amount)}</th></tr></thead>
  <tbody>${rows}</tbody>
</table>
<table class="sums">
  <tr><td>${esc(L.subtotal)}</td><td class="n">${money(s.subtotal_paisa)}</td></tr>
  ${s.discount_paisa > 0 ? `<tr><td>${esc(L.discount)}</td><td class="n">- ${money(s.discount_paisa)}</td></tr>` : ""}
  <tr class="total"><td>${esc(L.total)}</td><td class="n">${money(s.total_paisa)}</td></tr>
</table>
${qr}
<footer>${esc(L.footer)}</footer>
</body></html>`;
}

const CSS = `@page{size:A4;margin:14mm}*{box-sizing:border-box}body{font-family:"Noto Sans Devanagari","Noto Sans",sans-serif;color:#17201C;font-size:12px;line-height:1.45;margin:0;position:relative}
header{display:flex;justify-content:space-between;gap:16px;border-bottom:2px solid #0B6E4F;padding-bottom:10px}h1{font-size:20px;margin:0 0 2px}h2{font-size:18px;margin:0 0 4px;color:#0B6E4F;text-transform:uppercase}.doc{text-align:right}
.who{margin:12px 0;display:flex;flex-direction:column;gap:2px}.who span{display:inline-block;min-width:90px;color:#55625C}
table{width:100%;border-collapse:collapse;margin-top:8px}th{text-align:left;border-bottom:1px solid #17201C;padding:6px 4px;font-size:11px;color:#55625C}td{padding:6px 4px;border-bottom:1px solid #E1E8E4;vertical-align:top}.n{text-align:right;white-space:nowrap}
.sums{width:50%;margin-left:50%}.sums td{border:none;padding:3px 4px}.total td{font-size:15px;font-weight:700;border-top:2px solid #17201C}
.qr{margin-top:18px;width:120px}.qr svg{width:110px;height:110px}.scan{font-size:10px;color:#55625C}.url{font-size:7px;color:#8A968F;word-break:break-all}
footer{margin-top:18px;font-size:10px;color:#8A968F;text-align:center}.void{position:absolute;top:35%;left:0;right:0;text-align:center;font-size:64px;font-weight:700;color:rgba(180,35,24,.25);transform:rotate(-20deg)}`;
