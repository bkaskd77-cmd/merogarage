import { describe, expect, it } from "vitest";
import { escapeHtml, relTime, renderJobPage, renderNotFound, type PublicJob } from "../src/render";

const now = new Date("2026-11-29T10:00:00Z"); // 15:45 in Nepal

function job(over: Partial<PublicJob["job"]> = {}, extra: Partial<PublicJob> = {}): PublicJob {
  return {
    garage: { name: "Ganesh Auto", phone: "+9779800000001" },
    plate: "BA-86-PA-4567",
    customer_first_name: "Ram",
    job: {
      number: 12,
      status: "working",
      complaint: "Servicing",
      promised_at: null,
      delivered_at: null,
      subtotal_paisa: 135000,
      discount_paisa: 0,
      total_paisa: 135000,
      estimate_version: 3,
      approved_version: null,
      approved_at: null,
      call_requested_at: null,
      ...over,
    },
    lines: [
      { kind: "part", description: "Engine oil", qty: 1, unit_price_paisa: 85000, line_total_paisa: 85000 },
      { kind: "labour", description: "Servicing", qty: 1, unit_price_paisa: 50000, line_total_paisa: 50000 },
    ],
    events: [{ kind: "status", status: "received", at: "2026-11-29T04:20:00Z" }],
    ...extra,
  };
}

describe("estimate page", () => {
  it("shows plate, total and both buttons in Nepali", () => {
    const html = renderJobPage(job(), "ne", null, now);
    expect(html).toContain('lang="ne"');
    expect(html).toContain("बा ८६ प ४५६७");
    expect(html).toContain("रु १,३५०");
    expect(html).toContain('value="approve"');
    expect(html).toContain('value="call"');
    expect(html).toContain('name="version" value="3"');
    expect(html).toContain("इस्टिमेट");
    expect(html).toContain("tel:+9779800000001");
  });

  it("never says Tax Invoice and never contains scripts", () => {
    for (const lang of ["ne", "en"] as const) {
      const html = renderJobPage(job(), lang, null, now);
      expect(html.toLowerCase()).not.toContain("invoice");
      expect(html).not.toContain("<script");
    }
  });

  it("escapes everything that comes from the database", () => {
    const html = renderJobPage(
      job({ complaint: '<img src=x onerror="alert(1)">' }, {
        garage: { name: "<b>Evil</b>", phone: '"><script>' },
        lines: [{ kind: "part", description: "<script>alert(1)</script>", qty: 1, unit_price_paisa: 1, line_total_paisa: 1 }],
      }),
      "en",
      null,
      now,
    );
    expect(html).not.toContain("<script>");
    expect(html).not.toContain("<img");
    expect(html).not.toContain("<b>Evil");
    expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(escapeHtml(`a&<>"'`)).toBe("a&amp;&lt;&gt;&quot;&#39;");
  });

  it("shows approved state without the approve button", () => {
    const html = renderJobPage(job({ approved_version: 3, approved_at: "2026-11-29T09:00:00Z" }), "en", null, now);
    expect(html).toContain("You approved this estimate (Today 14:45)");
    expect(html).not.toContain('value="approve"');
    expect(html).toContain('value="call"');
  });

  it("asks again when the price changed after approval", () => {
    const html = renderJobPage(job({ approved_version: 2, approved_at: "2026-11-29T09:00:00Z" }), "en", null, now);
    expect(html).toContain("changed after your approval");
    expect(html).toContain('value="approve"');
  });

  it("has no buttons while the estimate is empty or the job is delivered", () => {
    expect(renderJobPage(job({ total_paisa: 0, subtotal_paisa: 0 }, { lines: [] }), "en", null, now)).not.toContain("<form");
    const delivered = renderJobPage(job({ status: "delivered", delivered_at: "2026-11-28T12:00:00Z" }), "en", null, now);
    expect(delivered).not.toContain("<form");
    expect(delivered).toContain("Vehicle delivered (Yesterday 17:45)");
  });

  it("shows a notice after a button press", () => {
    expect(renderJobPage(job(), "en", "approved", now)).toContain("The garage has your approval");
    expect(renderJobPage(job(), "en", "changed", now)).toContain("changed just now");
  });

  it("shows only the first name the database sends", () => {
    expect(renderJobPage(job(), "en", null, now)).toContain("Namaste Ram ji");
  });

  it("not-found page works in both languages", () => {
    expect(renderNotFound("ne")).toContain("लिंक चलेन");
    expect(renderNotFound("en")).toContain("Link not working");
  });

  it("stays small", () => {
    expect(new TextEncoder().encode(renderJobPage(job(), "ne", null, now)).length).toBeLessThan(15_000);
  });
});

describe("relTime (Nepal time)", () => {
  it("handles today, yesterday, tomorrow and days", () => {
    expect(relTime("2026-11-29T04:20:00Z", "en", now)).toBe("Today 10:05");
    expect(relTime("2026-11-28T18:30:00Z", "en", now)).toBe("Today 00:15"); // after midnight in Nepal
    expect(relTime("2026-11-28T18:00:00Z", "en", now)).toBe("Yesterday 23:45");
    expect(relTime("2026-11-30T12:15:00Z", "en", now)).toBe("Tomorrow 18:00");
    expect(relTime("2026-11-25T12:00:00Z", "ne", now)).toBe("४ दिन अघि");
  });
});

describe("language switch", () => {
  it("offers the other language", () => {
    expect(renderJobPage(job(), "ne", null, now)).toContain('href="?lang=en">English</a>');
    expect(renderJobPage(job(), "en", null, now)).toContain('href="?lang=ne">नेपाली</a>');
  });
});

describe("receipt", () => {
  const delivered = job(
    { status: "delivered", delivered_at: "2026-11-29T06:00:00Z", receipt_no: 7, paid_paisa: 100000, balance_paisa: 35000 },
    { garage: { name: "Ganesh Auto", phone: "+9779800000001", address: "Kalanki, Kathmandu" }, payments: [{ amount_paisa: 100000, method: "cash", received_at: "2026-11-29T06:00:00Z" }] },
  );
  it("shows the receipt number, BS date, payments and balance in Nepali", () => {
    const html = renderJobPage(delivered, "ne", null, now);
    expect(html).toContain("<h2>रसिद</h2>");
    expect(html).toContain("रसिद नं. R-७");
    expect(html).toContain("२०८३ मंसिर १३");
    expect(html).toContain("नगद");
    expect(html).toContain("रु ३५०");
    expect(html).toContain("Kalanki, Kathmandu");
    expect(html).not.toContain("<form");
  });
  it("says fully paid in English when nothing is left", () => {
    const html = renderJobPage({ ...delivered, job: { ...delivered.job, paid_paisa: 135000, balance_paisa: 0 } }, "en", null, now);
    expect(html).toContain("Receipt no. R-7");
    expect(html).toContain("13 Mangsir 2083");
    expect(html).toContain("Fully paid ✓");
    expect(html.toLowerCase()).not.toContain("invoice");
  });
  it("an open job is still an estimate", () => {
    expect(renderJobPage(job(), "ne", null, now)).toContain("<h2>इस्टिमेट</h2>");
  });
});

describe("progress steps", () => {
  it("ticks the done steps and rings the current one", () => {
    const html = renderJobPage(job({ status: "working" }), "en", null, now);
    expect(html).toContain('<ol class="steps"><li class="done"><span></span>Received</li><li class="cur"><span></span>Working</li><li><span></span>Ready</li>');
  });
  it("waiting for parts sits on the working step and says so", () => {
    const html = renderJobPage(job({ status: "waiting_parts" }), "ne", null, now);
    expect(html).toContain('<li class="cur"><span></span>काम हुँदै</li>');
    expect(html).toContain("पार्ट्स कुर्दै");
  });
  it("a delivered job has every step ticked; a cancelled job has no steps", () => {
    expect(renderJobPage(job({ status: "delivered", delivered_at: "2026-11-28T12:00:00Z" }), "en", null, now)).toContain('<li class="done"><span></span>Delivered</li>');
    expect(renderJobPage(job({ status: "cancelled" }), "en", null, now)).not.toContain('class="steps"');
  });
});

describe("udharo confirmation on the receipt", () => {
  const owing = job(
    { status: "delivered", delivered_at: "2026-11-29T06:00:00Z", receipt_no: 7, paid_paisa: 100000, balance_paisa: 35000 },
    { receipt: { number: 5, fiscal_year: 2083 }, confirmation: null, pay_days: [7, 15, 30] },
  );
  it("asks the customer to confirm the balance and pick 7, 15 or 30 days", () => {
    const html = renderJobPage(owing, "en", null, now);
    expect(html).toContain("I agree I still owe <strong>Rs 350</strong> to <strong>Ganesh Auto</strong> for job no. 12 (receipt R-5 · 2083/84).");
    expect(html).toContain('<input type="hidden" name="answer" value="confirm"><input type="hidden" name="amount" value="35000">');
    for (const d of [7, 15, 30]) expect(html).toContain(`<button name="days" value="${d}">${d} days</button>`);
    expect(html.toLowerCase()).not.toContain("legally");
    expect(html.toLowerCase()).not.toContain("binding");
    expect(html).not.toContain("<script");
  });
  it("offers the garage's own day choices (at most 3, 1–90 days)", () => {
    const html = renderJobPage({ ...owing, pay_days: [3, 10, 100] }, "en", null, now);
    for (const d of [3, 10]) expect(html).toContain(`<button name="days" value="${d}">${d} days</button>`);
    expect(html).not.toContain('value="100"');
    expect(html).not.toContain('value="7"');
  });
  it("works in Nepali", () => {
    const html = renderJobPage(owing, "ne", null, now);
    expect(html).toContain("<strong>रु ३५०</strong>");
    expect(html).toContain("रसिद R-५");
    expect(html).toContain(">१५ दिन</button>");
  });
  it("escapes the garage name inside the sentence", () => {
    const html = renderJobPage({ ...owing, garage: { name: "<b>Evil</b>", phone: "1" } }, "en", null, now);
    expect(html).toContain("<strong>&lt;b&gt;Evil&lt;/b&gt;</strong>");
    expect(html).not.toContain("<b>Evil");
  });
  it("shows the confirmation instead of the buttons once confirmed", () => {
    const html = renderJobPage({ ...owing, confirmation: { amount_paisa: 35000, pay_by: "2026-12-14", confirmed_at: "2026-11-29T06:30:00Z" } }, "en", null, now);
    expect(html).toContain("✓ You confirmed Rs 350 on 13 Mangsir 2083. Pay by 28 Mangsir 2083.");
    expect(html).not.toContain('name="days"');
    expect(html).not.toContain("has passed");
  });
  it("says when the pay-by date has passed", () => {
    const html = renderJobPage({ ...owing, confirmation: { amount_paisa: 35000, pay_by: "2026-11-28", confirmed_at: "2026-11-21T06:30:00Z" } }, "en", null, now);
    expect(html).toContain("The pay-by date (12 Mangsir 2083) has passed.");
  });
  it("no buttons when nothing is owed, the job is open, or the database is older", () => {
    expect(renderJobPage({ ...owing, job: { ...owing.job, paid_paisa: 135000, balance_paisa: 0 } }, "en", null, now)).not.toContain('name="days"');
    expect(renderJobPage({ ...owing, job: { ...owing.job, status: "ready", delivered_at: null, receipt_no: null } }, "en", null, now)).not.toContain('name="days"');
    expect(renderJobPage({ ...owing, pay_days: undefined }, "en", null, now)).not.toContain('name="days"');
  });
  it("shows a notice for every answer", () => {
    expect(renderJobPage(owing, "en", "confirmed", now)).toContain("The garage has your confirmation");
    expect(renderJobPage(owing, "en", "amount", now)).toContain("The amount changed just now");
    expect(renderJobPage(owing, "en", "busy", now)).toContain("Too many tries today");
    expect(renderJobPage(owing, "ne", "nothing_due", now)).toContain("केही बाँकी छैन");
  });
});

describe("parts expected date", () => {
  it("shows the expected date only while the job waits for parts", () => {
    const waiting = renderJobPage(job({ status: "waiting_parts" }, { parts_expected_on: "2026-12-10" }), "en", null, now);
    expect(waiting).toContain("Parts expected by:");
    expect(renderJobPage(job({ status: "waiting_parts" }, { parts_expected_on: "2026-12-10" }), "ne", null, now)).toContain("पार्ट्स आउने अनुमानित मिति");
    expect(renderJobPage(job({ status: "working" }, { parts_expected_on: "2026-12-10" }), "en", null, now)).not.toContain("Parts expected by:");
    // older databases leave it out
    expect(renderJobPage(job({ status: "waiting_parts" }), "en", null, now)).not.toContain("Parts expected by:");
  });
});

describe("pay before pickup", () => {
  const payTo = { esewa: "9801234567", bank_name: "NIC Asia", bank_account_name: "Ganesh Auto", bank_account_number: "0123 4567 8901", note: "Write the plate number" };
  const ready = job({ status: "ready", paid_paisa: 0, balance_paisa: 100000 }, { pay_to: payTo, claim: null });
  it("shows the garage's own details and one button per method it set", () => {
    const html = renderJobPage(ready, "en", null, now);
    expect(html).toContain("Pay the garage directly");
    expect(html).toContain("<strong>9801234567</strong>");
    expect(html).toContain("NIC Asia · Ganesh Auto");
    expect(html).toContain("Write the plate number");
    expect(html).toContain("MeroGarage never receives it");
    expect(html).toContain('<input type="hidden" name="answer" value="paid"><input type="hidden" name="amount" value="100000">');
    expect(html).toContain('<button name="method" value="esewa">I paid by eSewa</button>');
    expect(html).toContain('<button name="method" value="bank">I paid by bank transfer</button>');
    expect(html).not.toContain('value="khalti"');
    expect(html).toContain("Balance");
  });
  it("escapes what the garage typed", () => {
    const html = renderJobPage({ ...ready, pay_to: { esewa: "<img src=x>", note: "<script>x</script>" } }, "en", null, now);
    expect(html).not.toContain("<img src=x>");
    expect(html).not.toContain("<script>x");
  });
  it("a pending claim replaces the buttons; a claim not found shows them again with a warning", () => {
    const claim = { amount_paisa: 100000, method: "esewa" as const, status: "pending" as const, claimed_at: "2026-11-29T06:30:00Z" };
    const pending = renderJobPage({ ...ready, claim }, "en", null, now);
    expect(pending).toContain("You told the garage you paid Rs 1,000 by eSewa");
    expect(pending).not.toContain('name="method"');
    const notFound = renderJobPage({ ...ready, claim: { ...claim, status: "not_received" } }, "ne", null, now);
    expect(notFound).toContain("भेटेन");
    expect(notFound).toContain('name="method"');
  });
  it("nothing while the job is open, when nothing is owed, or with an older database", () => {
    expect(renderJobPage({ ...ready, job: { ...ready.job, status: "working" } }, "en", null, now)).not.toContain("Pay the garage directly");
    expect(renderJobPage({ ...ready, job: { ...ready.job, paid_paisa: 100000, balance_paisa: 0 } }, "en", null, now)).not.toContain("Pay the garage directly");
    expect(renderJobPage({ ...ready, pay_to: undefined }, "en", null, now)).not.toContain("Pay the garage directly");
  });
  it("thanks the customer after the claim", () => {
    expect(renderJobPage(ready, "en", "claimed", now)).toContain("The garage has been told");
  });
});
