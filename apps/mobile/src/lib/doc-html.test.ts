import { describe, expect, it } from "vitest";
import { docHtml, qrSvg, type PdfDoc, type PdfLabels } from "./doc-html";

const L: PdfLabels = {
  title: { estimate: "Estimate", receipt: "Receipt" },
  number: "No.",
  date: "Date",
  customer: "Customer",
  vehicle: "Vehicle",
  job: "Job",
  item: "Item",
  qty: "Qty",
  rate: "Rate",
  amount: "Amount",
  subtotal: "Subtotal",
  discount: "Discount",
  total: "Total",
  pan: "PAN",
  scan: "Scan to check",
  cancelled: "CANCELLED",
  footer: "MeroGarage",
};

const doc: PdfDoc = {
  kind: "receipt",
  fiscal_year: 2083,
  number: 12,
  issued_at: "2026-12-06T06:00:00Z",
  status: "issued",
  snapshot: {
    v: 1,
    garage: { name: "Ganesh <Auto>", phone: "+9779800000001", address: "Kalanki, Kathmandu", pan: "123456789", vat_registered: false },
    customer: { name: "Ram", phone: "+9779800000011" },
    vehicle: { plate: "BA 86 PA 4567", make: "Honda", model: null },
    job: { number: 7, complaint: "Servicing", odometer_km: 12000 },
    lines: [{ kind: "part", description: "Engine oil", qty: 1, unit_price_paisa: 85000, line_total_paisa: 85000, part_source: "local_seller" }],
    subtotal_paisa: 85000,
    discount_paisa: 0,
    total_paisa: 85000,
    estimate_version: 2,
  },
};
const URL = "https://merogarage-link.merogarage.workers.dev/d/" + "C".repeat(43);

describe("printable document", () => {
  it("shows the frozen copy: garage, number, customer, vehicle, lines, total, escaped", () => {
    const h = docHtml(doc, "en", L, URL);
    expect(h).toContain("Ganesh &lt;Auto&gt;");
    expect(h).not.toContain("<Auto>");
    expect(h).toContain("R-12 · 2083/84");
    expect(h).toContain("PAN: 123456789");
    expect(h).toContain("9800000011");
    expect(h).toContain("BA 86 PA 4567 · Honda");
    expect(h).toContain("Engine oil");
    expect(h).toMatch(/850/);
  });
  it("has the QR code of the check page, or none when the page is not set up", () => {
    expect(docHtml(doc, "en", L, URL)).toContain("<svg");
    expect(docHtml(doc, "en", L, URL)).toContain(URL);
    expect(docHtml(doc, "en", L, null)).not.toContain("<svg");
    expect(qrSvg(URL)).toMatch(/^<svg[\s\S]*<\/svg>$/);
  });
  it("marks a cancelled document and never says Tax Invoice", () => {
    expect(docHtml({ ...doc, status: "cancelled" }, "en", L, URL)).toContain("CANCELLED");
    expect(docHtml(doc, "en", L, URL)).not.toContain("CANCELLED");
    expect(docHtml(doc, "en", L, URL).toLowerCase()).not.toContain("tax invoice");
  });
  it("Nepali digits in Nepali", () => {
    expect(docHtml(doc, "ne", L, URL)).toContain("R-१२ · २०८३/८४");
  });
  it("does not print where the part came from (garage's own business)", () => {
    expect(docHtml(doc, "en", L, URL)).not.toContain("local_seller");
  });
});
