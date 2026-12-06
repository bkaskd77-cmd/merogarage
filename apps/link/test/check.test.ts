import { afterEach, describe, expect, it, vi } from "vitest";
import { handle, type Env } from "../src/index";
import { renderDocCheck, type PublicDocCheck } from "../src/render";

const env: Env = { SUPABASE_URL: "https://db.example.test", SUPABASE_PUBLISHABLE_KEY: "pk_test" };
const CODE = "B".repeat(43);
const page = (path: string, init?: RequestInit) => handle(new Request(`https://link.example.test${path}`, init), env);

const doc: PublicDocCheck = {
  garage: "Ganesh <Auto>",
  kind: "receipt",
  fiscal_year: 2083,
  number: 12,
  issued_at: "2026-12-06T06:00:00Z",
  status: "issued",
  cancelled_at: null,
  replaced: false,
  total_paisa: 135000,
};

function mockDb(reply: unknown, ok = true) {
  const fn = vi.fn(async () => new Response(JSON.stringify(reply), { status: ok ? 200 : 400 }));
  vi.stubGlobal("fetch", fn);
  return fn;
}
afterEach(() => vi.unstubAllGlobals());

describe("QR document check page", () => {
  it("shows a genuine receipt: garage, number, date and total, escaped", () => {
    const html = renderDocCheck(doc, "en");
    expect(html).toContain("Genuine document, issued by Ganesh &lt;Auto&gt;");
    expect(html).toContain("R-12 · 2083/84");
    expect(html).toContain("Receipt");
    expect(html).toMatch(/1,350/);
    expect(html).not.toContain("<Auto>");
  });
  it("in Nepali by default, with Nepali digits", () => {
    const html = renderDocCheck(doc, "ne");
    expect(html).toContain("सक्कली कागजात");
    expect(html).toContain("R-१२ · २०८३/८४");
  });
  it("warns when cancelled or when a newer estimate exists", () => {
    expect(renderDocCheck({ ...doc, status: "cancelled", cancelled_at: "2026-12-07T06:00:00Z" }, "en")).toContain("It is not valid");
    expect(renderDocCheck({ ...doc, kind: "estimate", replaced: true }, "en")).toContain("a newer estimate exists");
  });
  it("asks the database with the code and the public key only", async () => {
    const db = mockDb(doc);
    const res = await page(`/d/${CODE}?lang=en`);
    expect(res.status).toBe(200);
    expect(await res.text()).toContain("Document check");
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(res.headers.get("X-Robots-Tag")).toContain("noindex");
    const [url, init] = db.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://db.example.test/rest/v1/rpc/check_document");
    expect(JSON.parse(String(init.body))).toEqual({ p_token: CODE });
  });
  it("unknown code: not found, and a bad code never reaches the database", async () => {
    mockDb(null);
    expect((await page(`/d/${CODE}`)).status).toBe(404);
    const db = mockDb(doc);
    const res = await page("/d/short-code");
    expect(res.status).toBe(404);
    expect(await res.text()).toContain("कुनै कागजात भेटिएन");
    expect(db).not.toHaveBeenCalled();
  });
  it("is read only", async () => {
    const db = mockDb(doc);
    expect((await page(`/d/${CODE}`, { method: "POST" })).status).toBe(405);
    expect(db).not.toHaveBeenCalled();
  });
});
