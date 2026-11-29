import { describe, expect, it } from "vitest";
import { escapeHtml, relTime, renderJobPage, renderNotFound, type PublicJob } from "../src/lib/render";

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
