import { describe, expect, it } from "vitest";
import {
  addDays,
  canLogSend,
  customDateOk,
  customReminderSchema,
  expiryFromDue,
  remindFromExpiry,
  vehicleAttributesSchema,
  vehicleDateGetsReminder,
  vehicleDateKey,
  vehicleDateOk,
  daysBetween,
  isQuietHours,
  nepalToday,
  nextServiceOn,
  reminderGroup,
  reminderMessage,
  remindOn,
  serviceDaysFor,
  serviceDaysSchema,
  smsUrl,
  whatsappUrl,
} from "../src";

// Nepal is UTC+5:45: 15:15 UTC = 21:00 NPT, 01:15 UTC = 07:00 NPT, 18:15 UTC = 00:00 NPT.
const utc = (s: string) => new Date(`${s}Z`);

describe("nepalToday", () => {
  it("uses the Nepal date, not UTC", () => {
    expect(nepalToday(utc("2026-11-29T18:14:00"))).toBe("2026-11-29"); // 23:59 NPT
    expect(nepalToday(utc("2026-11-29T18:15:00"))).toBe("2026-11-30"); // 00:00 NPT
  });
});

describe("addDays / daysBetween", () => {
  it("crosses months and years", () => {
    expect(addDays("2026-12-30", 3)).toBe("2027-01-02");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
    expect(daysBetween("2026-11-29", "2027-02-27")).toBe(90);
    expect(daysBetween("2026-11-29", "2026-11-22")).toBe(-7);
  });
});

describe("night lock (21:00–07:00 Nepal time)", () => {
  it.each([
    ["2026-11-29T15:14:00", false], // 20:59
    ["2026-11-29T15:15:00", true], // 21:00
    ["2026-11-29T18:15:00", true], // 00:00
    ["2026-11-30T01:14:00", true], // 06:59
    ["2026-11-30T01:15:00", false], // 07:00
    ["2026-11-30T06:00:00", false], // 11:45
  ])("%s UTC → quiet %s", (t, quiet) => {
    expect(isQuietHours(utc(t))).toBe(quiet);
  });
  it("server records a send until 21:15, never before 07:00", () => {
    expect(canLogSend(utc("2026-11-29T15:29:00"))).toBe(true); // 21:14
    expect(canLogSend(utc("2026-11-29T15:30:00"))).toBe(false); // 21:15
    expect(canLogSend(utc("2026-11-30T01:14:00"))).toBe(false); // 06:59
    expect(canLogSend(utc("2026-11-30T01:15:00"))).toBe(true); // 07:00
  });
});

describe("service interval", () => {
  it("defaults: 90 days two-wheeler, 180 car and other", () => {
    expect(serviceDaysFor("two_wheeler")).toBe(90);
    expect(serviceDaysFor("car")).toBe(180);
    expect(serviceDaysFor("other")).toBe(180);
    expect(serviceDaysFor(null)).toBe(180);
  });
  it("garage settings win", () => {
    expect(serviceDaysFor("two_wheeler", { two_wheeler: 60 })).toBe(60);
    expect(serviceDaysFor("car", { two_wheeler: 60 })).toBe(180);
  });
  it("next service = Nepal delivery date + interval", () => {
    // Delivered 23:30 NPT on 29 Nov (17:45 UTC) → counts from 29 Nov.
    expect(nextServiceOn("2026-11-29T17:45:00Z", "two_wheeler")).toBe("2027-02-27");
    // Delivered 00:30 NPT on 30 Nov (18:45 UTC on the 29th) → counts from 30 Nov.
    expect(nextServiceOn("2026-11-29T18:45:00Z", "two_wheeler")).toBe("2027-02-28");
    expect(nextServiceOn("2026-11-29T06:00:00Z", "car", { car: 365 })).toBe("2027-11-29");
  });
  it("settings schema: whole days 15–730, all kinds, nothing else", () => {
    expect(serviceDaysSchema.safeParse({ two_wheeler: 90, car: 180, other: 180 }).success).toBe(true);
    expect(serviceDaysSchema.safeParse({ two_wheeler: 14, car: 180, other: 180 }).success).toBe(false);
    expect(serviceDaysSchema.safeParse({ two_wheeler: 90, car: 731, other: 180 }).success).toBe(false);
    expect(serviceDaysSchema.safeParse({ two_wheeler: 90.5, car: 180, other: 180 }).success).toBe(false);
    expect(serviceDaysSchema.safeParse({ two_wheeler: 90, car: 180 }).success).toBe(false);
    expect(serviceDaysSchema.safeParse({ two_wheeler: 90, car: 180, other: 180, bus: 30 }).success).toBe(false);
  });
});

describe("list groups", () => {
  const today = "2026-11-29";
  it.each([
    ["2026-10-30", "overdue"],
    ["2026-10-29", null], // 31 days late: dropped
    ["2026-11-28", "overdue"],
    ["2026-11-29", "today"],
    ["2026-11-30", "soon"],
    ["2026-12-06", "soon"],
    ["2026-12-07", null],
  ])("%s → %s", (on, group) => {
    expect(reminderGroup(on, today)).toBe(group);
  });
  it("snooze moves the day forward, never back", () => {
    expect(remindOn({ due_on: "2026-11-20", snoozed_until: "2026-12-02" })).toBe("2026-12-02");
    expect(remindOn({ due_on: "2026-11-20", snoozed_until: "2026-11-10" })).toBe("2026-11-20");
    expect(remindOn({ due_on: "2026-11-20", snoozed_until: null })).toBe("2026-11-20");
  });
});

describe("reminder message", () => {
  const base = { customerName: " राम ", garageName: "गणेश अटो वर्कशप", garagePhone: "+9779841234567", plateKey: "BA-86-PA-4567" };
  it("Nepali service text in the garage's name, with opt-out", () => {
    const text = reminderMessage({ ...base, lang: "ne", kind: "service" });
    expect(text).toContain("नमस्ते राम जी, गणेश अटो वर्कशप:");
    expect(text).toContain("सर्भिस");
    expect(text).toContain("९८४१२३४५६७");
    expect(text).toContain("'रोक'");
  });
  it("English text with STOP", () => {
    const text = reminderMessage({ ...base, customerName: "Ram", garageName: "Ganesh Auto", lang: "en", kind: "service" });
    expect(text).toBe(
      "Hello Ram, Ganesh Auto: your BA 86 PA 4567 is due for service. Please call before you come: 9841234567. Reply 'STOP' if you don't want reminders.",
    );
  });
  it("bluebook and insurance show the BS date", () => {
    expect(reminderMessage({ ...base, lang: "en", kind: "bluebook", dateOn: "2024-04-13" })).toContain("1 Baisakh 2081");
    expect(reminderMessage({ ...base, lang: "ne", kind: "insurance", dateOn: "2024-04-13" })).toContain("२०८१ बैशाख १");
  });
  it("custom uses the garage's note", () => {
    expect(reminderMessage({ ...base, lang: "en", kind: "custom", note: " check brakes again " })).toContain(": check brakes again Please");
  });
});

describe("send links", () => {
  it("WhatsApp: number without +, text encoded", () => {
    expect(whatsappUrl("+9779841234567", "a b&c")).toBe("https://wa.me/9779841234567?text=a%20b%26c");
  });
  it("SMS: number and body", () => {
    expect(smsUrl("+9779841234567", "नमस्ते")).toBe(`sms:+9779841234567?body=${encodeURIComponent("नमस्ते")}`);
  });
});

describe("vehicle dates (bluebook, insurance)", () => {
  const today = "2026-11-29";
  it("reminder comes 7 days before the date", () => {
    expect(remindFromExpiry("2027-01-05")).toBe("2026-12-29");
    expect(expiryFromDue("2026-12-29")).toBe("2027-01-05");
    expect(vehicleDateKey("bluebook")).toBe("bluebook_expiry");
  });
  it.each([
    ["2026-12-15", true],
    ["2015-01-01", true],
    ["2014-12-31", false], // too old
    ["2029-11-28", true], // 1095 days ahead
    ["2029-11-30", false], // more than 3 years ahead
    ["2027-02-30", false], // no such day
    ["27-01-01", false],
  ])("date %s ok %s", (iso, ok) => {
    expect(vehicleDateOk(iso, today)).toBe(ok);
  });
  it("no reminder for a date that ended more than a month ago", () => {
    expect(vehicleDateGetsReminder("2026-11-06", today)).toBe(true); // reminder 30 days ago
    expect(vehicleDateGetsReminder("2026-11-05", today)).toBe(false); // reminder 31 days ago
  });
  it("vehicle attributes accept the two dates, nothing else new", () => {
    expect(vehicleAttributesSchema.safeParse({ kind: "car", fuel: "petrol", bluebook_expiry: "2027-01-05" }).success).toBe(true);
    expect(vehicleAttributesSchema.safeParse({ kind: "car", fuel: "petrol", insurance_expiry: "5 Jan" }).success).toBe(false);
    expect(vehicleAttributesSchema.safeParse({ kind: "car", fuel: "petrol", tax_expiry: "2027-01-05" }).success).toBe(false);
  });
});

describe("custom reminders", () => {
  const today = "2026-11-29";
  it("needs a note (trimmed, up to 120)", () => {
    const r = customReminderSchema.safeParse({ note: "  Check brakes  ", dueOn: "2026-12-10" });
    expect(r.success && r.data.note).toBe("Check brakes");
    expect(customReminderSchema.safeParse({ note: "  ", dueOn: "2026-12-10" }).success).toBe(false);
    expect(customReminderSchema.safeParse({ note: "x".repeat(121), dueOn: "2026-12-10" }).success).toBe(false);
  });
  it("date from today up to about 3 years", () => {
    expect(customDateOk("2026-11-29", today)).toBe(true);
    expect(customDateOk("2026-11-28", today)).toBe(false);
    expect(customDateOk(addDays(today, 1100), today)).toBe(true);
    expect(customDateOk(addDays(today, 1101), today)).toBe(false);
    expect(customDateOk("2026-02-30", today)).toBe(false);
  });
});
