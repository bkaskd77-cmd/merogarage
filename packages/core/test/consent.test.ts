import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CONSENT_PURPOSES, consentState, daysLeft, DEFAULT_SHARE_DAYS, isValidShareDays, MAX_CLAIM_TRIES_PER_DAY } from "../src";

const now = new Date("2026-12-06T06:00:00Z");

describe("consent state", () => {
  it("withdrawn wins, then expired, else active", () => {
    expect(consentState({ withdrawn_at: "2026-12-01T00:00:00Z", expires_at: "2027-03-01T00:00:00Z" }, now)).toBe("withdrawn");
    expect(consentState({ withdrawn_at: null, expires_at: "2026-12-06T06:00:00Z" }, now)).toBe("expired");
    expect(consentState({ withdrawn_at: null, expires_at: "2026-12-07T00:00:00Z" }, now)).toBe("active");
    expect(consentState({ withdrawn_at: null, expires_at: null }, now)).toBe("active"); // reminders have no end date
  });
  it("days left, rounded up", () => {
    expect(daysLeft("2026-12-06T07:00:00Z", now)).toBe(1);
    expect(daysLeft("2027-03-06T06:00:00Z", now)).toBe(90);
    expect(daysLeft("2026-12-01T00:00:00Z", now)).toBe(0);
    expect(daysLeft(null, now)).toBeNull();
  });
  it("share length 1–365 days, 90 by default", () => {
    expect(DEFAULT_SHARE_DAYS).toBe(90);
    expect(isValidShareDays(90)).toBe(true);
    expect(isValidShareDays(0)).toBe(false);
    expect(isValidShareDays(366)).toBe(false);
    expect(isValidShareDays(1.5)).toBe(false);
  });
  it("purposes, share length and claim limit match the database", () => {
    const sql = readFileSync(new URL("../../../supabase/migrations/20261206000023_owners_consents.sql", import.meta.url), "utf8");
    expect(sql).toContain(`purpose in (${CONSENT_PURPOSES.map((p) => `'${p}'`).join(", ")})`);
    expect(sql).toContain(`p_days int default ${DEFAULT_SHARE_DAYS}`);
    expect(sql).toContain(`>= ${MAX_CLAIM_TRIES_PER_DAY} then`);
  });
});
