import { describe, expect, it } from "vitest";
import { POST } from "./[token]/route";

const ctx = (token: string) => ({ params: Promise.resolve({ token }) });

describe("POST /e/<token> hardening", () => {
  it("a non-form body redirects with an error instead of crashing", async () => {
    const req = new Request("https://example.test/e/abc", { method: "POST", body: "{not a form", headers: { "Content-Type": "application/json" } });
    const res = await POST(req, ctx("abc"));
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toContain("done=error");
  });
  it("a bad token never reaches the database", async () => {
    const body = new URLSearchParams({ answer: "approve", version: "1", lang: "en" });
    const req = new Request("https://example.test/e/short", { method: "POST", body, headers: { "Content-Type": "application/x-www-form-urlencoded" } });
    const res = await POST(req, ctx("short"));
    expect(res.headers.get("location")).toContain("lang=en&done=error");
  });
});
