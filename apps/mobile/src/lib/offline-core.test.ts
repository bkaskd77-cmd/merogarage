import { describe, expect, it } from "vitest";
import { filterVehicles, isNetworkError, keysToPrune } from "./offline-core";

describe("isNetworkError", () => {
  it.each([
    [{ message: "TypeError: Network request failed" }, true],
    [{ message: "Failed to fetch" }, true],
    [{ name: "AbortError", message: "Aborted" }, true],
    [{ name: "AuthRetryableFetchError", message: "x" }, true],
    [{ message: "AbortError: The operation was aborted." }, true],
    [{ code: "42501", message: "permission denied for table jobs" }, false],
    [{ code: "P0001", message: "job_closed" }, false],
    [null, false],
    ["Network request failed", false],
  ])("%j → %s", (e, net) => {
    expect(isNetworkError(e)).toBe(net);
  });
});

describe("filterVehicles (offline search)", () => {
  const rows = [
    { identifier_key: "BA-86-PA-4567", customer_name: "Ram Thapa", customer_phone: "+9779841234567" },
    { identifier_key: "BA-2-CHA-2222", customer_name: "Sita Rai", customer_phone: "+9779800000012" },
  ];
  it("by plate, ignoring spaces and case", () => {
    expect(filterVehicles(rows, "ba 86 pa").map((r) => r.customer_name)).toEqual(["Ram Thapa"]);
    expect(filterVehicles(rows, "2222").map((r) => r.customer_name)).toEqual(["Sita Rai"]);
  });
  it("by name and by phone digits (also Nepali digits)", () => {
    expect(filterVehicles(rows, "sita").length).toBe(1);
    expect(filterVehicles(rows, "९८४१").map((r) => r.customer_name)).toEqual(["Ram Thapa"]);
  });
  it("empty search returns everything", () => {
    expect(filterVehicles(rows, "  ").length).toBe(2);
  });
});

describe("keysToPrune", () => {
  it("keeps the newest, drops the oldest and the too-old", () => {
    const now = 1_000_000;
    const rows = [
      { key: "a", savedAt: now - 10 },
      { key: "b", savedAt: now - 20 },
      { key: "c", savedAt: now - 30 },
      { key: "old", savedAt: now - 5000 },
    ];
    expect(keysToPrune(rows, 2, now, 1000).sort()).toEqual(["c", "old"]);
    expect(keysToPrune(rows, 10, now, 1000)).toEqual(["old"]);
  });
});
