import { describe, expect, it } from "vitest";
import { avgDaysText, reportHtml, type GarageReport, type ReportLabels } from "./report-html";

const L: ReportLabels = {
  title: "Report",
  period: "Period",
  printed: "Printed",
  money: "Money received",
  total: "Total",
  cash: "Cash",
  qr: "QR",
  bank: "Bank",
  udharoCollected: "Of which old udharo collected",
  billed: "Work billed",
  labour: "Labour",
  parts: "Parts",
  other: "Other",
  discount: "Discount",
  jobs: "Jobs",
  newJobs: "New jobs",
  delivered: "Delivered",
  avgDays: "Average days to deliver",
  days: "{n} days",
  udharo: "Udharo",
  newUdharo: "New udharo",
  collected: "Udharo collected",
  udharoNow: "Udharo now, by age",
  age: { "0_30": "0–30 days", "31_60": "31–60 days", "61_90": "61–90 days", "90_plus": "90+ days" },
  ageJobs: "Jobs",
  confirmed: "Confirmed",
  byCount: "Top services by count",
  byAmount: "Top services by amount",
  service: "Service",
  times: "Times",
  amount: "Amount",
  none: "No services in this period.",
  privacy: "This report has no customer names or phone numbers.",
  footer: "MeroGarage",
};

const report: GarageReport = {
  from: "2026-11-17",
  to: "2026-12-15",
  money: { total_paisa: 170000, cash_paisa: 150000, qr_paisa: 20000, bank_paisa: 0, udharo_collected_paisa: 20000 },
  billed: { delivered_jobs: 2, total_paisa: 650000, discount_paisa: 5000, labour_paisa: 550000, parts_paisa: 100000, other_paisa: 0, avg_days_to_deliver: 1.25, new_udharo_paisa: 500000 },
  jobs: { new: 3, delivered: 2, avg_days_to_deliver: 1.25 },
  udharo: {
    new_paisa: 500000,
    collected_paisa: 20000,
    now: [
      { bucket: "0_30", jobs: 2, customers: 2, due_paisa: 500000, confirmed_paisa: 300000 },
      { bucket: "31_60", jobs: 1, customers: 1, due_paisa: 30000, confirmed_paisa: 30000 },
      { bucket: "61_90", jobs: 0, customers: 0, due_paisa: 0, confirmed_paisa: 0 },
      { bucket: "90_plus", jobs: 1, customers: 1, due_paisa: 10000, confirmed_paisa: 0 },
    ],
  },
  top_services: {
    by_count: [{ label: "Full service", times: 2, amount_paisa: 500000 }, { label: "<script>alert(1)</script>", times: 1, amount_paisa: 50000 }],
    by_amount: [{ label: "Full service", times: 2, amount_paisa: 500000 }],
  },
};
const meta = { garage: "Ganesh Auto", period: "Mangsir 2083", printedAt: new Date("2026-12-07T10:00:00Z") };

describe("report PDF", () => {
  it("has the garage, title, period and printed BS date", () => {
    const html = reportHtml(report, meta, "en", L);
    expect(html).toContain("<h1>Ganesh Auto</h1>");
    expect(html).toContain("<h2>Report</h2>");
    expect(html).toContain("Period: <strong>Mangsir 2083</strong>");
    expect(html).toContain("Printed: 21 Mangsir 2083");
    expect(html).toContain("@page{size:A4");
  });

  it("shows the money, work, jobs and udharo numbers", () => {
    const html = reportHtml(report, meta, "en", L);
    expect(html).toContain("<td>Total</td><td class=\"n\"><strong>Rs 1,700</strong></td>");
    expect(html).toContain("<td>Of which old udharo collected</td><td class=\"n\">Rs 200</td>");
    expect(html).toContain("<td>Discount</td><td class=\"n\">- Rs 50</td>");
    expect(html).not.toContain("<td>Other</td>"); // nothing billed as other
    expect(html).toContain("<td>Average days to deliver</td><td class=\"n\">1.3 days</td>");
    expect(html).toContain("<td>90+ days</td><td class=\"n\">1</td><td class=\"n\">Rs 100</td><td class=\"n\">Rs 0</td>");
    expect(html).toContain("<td class=\"n\">Rs 5,400</td><td class=\"n\">Rs 3,300</td>"); // udharo now: total and confirmed
  });

  it("lists the top services and escapes their names", () => {
    const html = reportHtml(report, meta, "en", L);
    expect(html).toContain("<td>1</td><td>Full service</td><td class=\"n\">2</td>");
    expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(html).not.toContain("<script>");
    const empty = reportHtml({ ...report, top_services: { by_count: [], by_amount: [] } }, meta, "en", L);
    expect(empty).toContain("No services in this period.");
  });

  it("is never an invoice and carries no customer data", () => {
    for (const lang of ["ne", "en"] as const) {
      const html = reportHtml(report, meta, lang, L);
      expect(html.toLowerCase()).not.toContain("invoice");
      expect(html).not.toMatch(/9[78]\d{8}/); // no phone numbers
    }
  });

  it("uses Nepali digits in Nepali", () => {
    const html = reportHtml(report, meta, "ne", { ...L, days: "{n} दिन" });
    expect(html).toContain("रु १,७००");
    expect(html).toContain("२०८३ मंसिर २१");
    expect(html).toContain("१.३ दिन");
  });

  it("average days shows a dash when nothing was delivered", () => {
    expect(avgDaysText(null, "en", "{n} days")).toBe("–");
    expect(avgDaysText(2, "en", "{n} days")).toBe("2.0 days");
  });
});
