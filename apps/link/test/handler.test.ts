import { afterEach, describe, expect, it, vi } from "vitest";
import { handle, type Env } from "../src/index";

const env: Env = { SUPABASE_URL: "https://db.example.test", SUPABASE_PUBLISHABLE_KEY: "pk_test" };
const TOKEN = "A".repeat(43);
const page = (path: string, init?: RequestInit) => handle(new Request(`https://link.example.test${path}`, init), env);

const job = {
  garage: { name: "Ganesh Auto", phone: "+9779800000001" },
  plate: "BA-86-PA-4567",
  customer_first_name: "Ram",
  job: {
    number: 12, status: "working", complaint: "Servicing", promised_at: null, created_at: "2026-11-29T05:00:00Z", delivered_at: null,
    subtotal_paisa: 100000, discount_paisa: 0, total_paisa: 100000, paid_paisa: 0, balance_paisa: 100000, receipt_no: null,
    estimate_version: 1, approved_version: null, approved_at: null, approval_method: null, call_requested_at: null,
  },
  lines: [{ kind: "part", description: "Engine oil", qty: 1, unit_price_paisa: 100000, line_total_paisa: 100000 }],
  payments: [],
  events: [],
};

function mockDb(reply: unknown, ok = true) {
  const fn = vi.fn(async () => new Response(JSON.stringify(reply), { status: ok ? 200 : 400 }));
  vi.stubGlobal("fetch", fn);
  return fn;
}

afterEach(() => vi.unstubAllGlobals());

describe("link page worker", () => {
  it("shows the job with strict security headers", async () => {
    const db = mockDb(job);
    const res = await page(`/e/${TOKEN}`);
    expect(res.status).toBe(200);
    expect(await res.text()).toContain("Engine oil");
    expect(res.headers.get("Content-Security-Policy")).toContain("default-src 'none'");
    expect(res.headers.get("Referrer-Policy")).toBe("no-referrer");
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(res.headers.get("Strict-Transport-Security")).toContain("max-age");
    const [url, init] = db.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://db.example.test/rest/v1/rpc/get_job_by_token");
    expect(JSON.parse(String(init.body))).toEqual({ p_token: TOKEN });
  });

  it("a malformed token never reaches the database", async () => {
    const db = mockDb(job);
    const res = await page("/e/short");
    expect(res.status).toBe(404);
    expect(db).not.toHaveBeenCalled();
  });

  it("unknown, expired or revoked links show 'not found'", async () => {
    mockDb(null);
    expect((await page(`/e/${TOKEN}`)).status).toBe(404);
  });

  it("a database or network failure shows 'not found', not a crash", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("network"))));
    expect((await page(`/e/${TOKEN}?lang=en`)).status).toBe(404);
  });

  it("approve records the answer and redirects back", async () => {
    const db = mockDb("approved");
    const body = new URLSearchParams({ answer: "approve", version: "1", lang: "en" });
    const res = await page(`/e/${TOKEN}`, { method: "POST", body });
    expect(res.status).toBe(303);
    expect(res.headers.get("Location")).toBe(`https://link.example.test/e/${TOKEN}?lang=en&done=approved`);
    const [, init] = db.mock.calls[0] as unknown as [string, RequestInit];
    expect(JSON.parse(String(init.body))).toEqual({ p_token: TOKEN, p_version: 1, p_answer: "approve" });
  });

  it("a changed estimate is reported", async () => {
    mockDb({ message: "version_mismatch" }, false);
    const res = await page(`/e/${TOKEN}`, { method: "POST", body: new URLSearchParams({ answer: "approve", version: "1" }) });
    expect(res.headers.get("Location")).toContain("done=changed");
  });

  it("a broken POST body redirects with an error", async () => {
    const db = mockDb("approved");
    const res = await page(`/e/${TOKEN}`, { method: "POST", body: "{not a form", headers: { "Content-Type": "application/json" } });
    expect(res.headers.get("Location")).toContain("done=error");
    expect(db).not.toHaveBeenCalled();
  });

  it("the customer confirms the balance and picks the days", async () => {
    const db = mockDb("confirmed");
    const body = new URLSearchParams({ answer: "confirm", amount: "35000", days: "15", lang: "en" });
    const res = await page(`/e/${TOKEN}`, { method: "POST", body });
    expect(res.status).toBe(303);
    expect(res.headers.get("Location")).toBe(`https://link.example.test/e/${TOKEN}?lang=en&done=confirmed`);
    const [url, init] = db.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://db.example.test/rest/v1/rpc/confirm_balance");
    expect(JSON.parse(String(init.body))).toEqual({ p_token: TOKEN, p_amount_paisa: 35000, p_days: 15 });
  });

  it("I have paid: tells the garage through claim_payment, never more", async () => {
    const db = mockDb("claimed");
    const res = await page(`/e/${TOKEN}`, { method: "POST", body: new URLSearchParams({ answer: "paid", method: "esewa", amount: "35000", lang: "en" }) });
    expect(res.status).toBe(303);
    expect(res.headers.get("Location")).toBe(`https://link.example.test/e/${TOKEN}?lang=en&done=claimed`);
    const [url, init] = db.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://db.example.test/rest/v1/rpc/claim_payment");
    expect(JSON.parse(String(init.body))).toEqual({ p_token: TOKEN, p_amount_paisa: 35000, p_method: "esewa" });
  });
  it("a bad method or amount never reaches the database", async () => {
    const db = mockDb("claimed");
    const forms: Array<Record<string, string>> = [{ method: "cash", amount: "35000" }, { method: "esewa", amount: "-1" }, { method: "esewa", amount: "1.5" }, { amount: "35000" }];
    for (const form of forms) {
      const res = await page(`/e/${TOKEN}`, { method: "POST", body: new URLSearchParams({ answer: "paid", ...form }) });
      expect(res.headers.get("Location")).toContain("done=error");
    }
    expect(db).not.toHaveBeenCalled();
  });
  it("each database answer to a claim gets its own notice", async () => {
    const cases: Array<[string, string]> = [["already", "claimed"], ["amount", "amount"], ["too_many", "busy"], ["not_due", "nothing_due"], ["weird", "error"]];
    for (const [reply, notice] of cases) {
      mockDb(reply);
      const res = await page(`/e/${TOKEN}`, { method: "POST", body: new URLSearchParams({ answer: "paid", method: "bank", amount: "35000" }) });
      expect(res.headers.get("Location")).toContain(`done=${notice}`);
    }
  });
  it("each database answer to a confirmation gets its own notice", async () => {
    const cases: Array<[string, string]> = [["already", "confirmed"], ["changed", "amount"], ["too_many", "busy"], ["not_due", "nothing_due"], ["weird", "error"]];
    for (const [reply, notice] of cases) {
      mockDb(reply);
      const res = await page(`/e/${TOKEN}`, { method: "POST", body: new URLSearchParams({ answer: "confirm", amount: "35000", days: "7" }) });
      expect(res.headers.get("Location")).toContain(`done=${notice}`);
    }
    mockDb({ message: "invalid_link" }, false);
    const closed = await page(`/e/${TOKEN}`, { method: "POST", body: new URLSearchParams({ answer: "confirm", amount: "35000", days: "7" }) });
    expect(closed.headers.get("Location")).toContain("done=error");
  });

  it("the garage's own day choice goes to the database, which checks it", async () => {
    const db = mockDb("confirmed");
    const body = new URLSearchParams({ answer: "confirm", amount: "35000", days: "10", lang: "en" });
    const res = await page(`/e/${TOKEN}`, { method: "POST", body });
    expect(res.headers.get("Location")).toContain("done=confirmed");
    const [, init] = db.mock.calls[0] as unknown as [string, RequestInit];
    expect(JSON.parse(String(init.body))).toEqual({ p_token: TOKEN, p_amount_paisa: 35000, p_days: 10 });
  });

  it("a wrong day count or amount never reaches the database", async () => {
    const db = mockDb("confirmed");
    for (const form of [{ days: "91", amount: "35000" }, { days: "0", amount: "35000" }, { days: "7.5", amount: "35000" }, { days: "7", amount: "0" }, { days: "7", amount: "12.5" }, { days: "7", amount: "abc" }, { days: "", amount: "35000" }]) {
      const res = await page(`/e/${TOKEN}`, { method: "POST", body: new URLSearchParams({ answer: "confirm", ...form }) });
      expect(res.headers.get("Location")).toContain("done=error");
    }
    expect(db).not.toHaveBeenCalled();
  });

  it("other paths and methods", async () => {
    expect((await page("/")).status).toBe(200);
    expect((await page("/admin")).status).toBe(404);
    expect((await page(`/e/${TOKEN}`, { method: "PUT" })).status).toBe(405);
  });
});
