import { describe, expect, it } from "vitest";
import type { Job, JobListRow } from "./jobs";
import {
  dependentSeqs,
  hasPendingForJob,
  overlayJob,
  overlayLines,
  overlayOpenJobs,
  pendingVehicle,
  pendingVehicleRows,
  uuidV4,
  type QueueItem,
} from "./sync-core";

const ORG = "org-1";
let seq = 0;
const base = () => ({ seq: ++seq, status: "pending" as const, error: null, createdAt: 1_700_000_000_000 + seq });
const vehicle = (localAssetId: string): QueueItem => ({
  ...base(),
  kind: "vehicle.add",
  payload: { localAssetId, localCustomerId: `c-${localAssetId}`, orgId: ORG, plate: "Ba 1 Pa 1", plateKey: "BA-1-PA-1", attributes: { kind: "two_wheeler" }, phone: "+9779800000011", name: "Ram", consent: true },
});
const create = (id: string, assetId = "a-1"): QueueItem => ({
  ...base(),
  kind: "job.create",
  payload: { id, orgId: ORG, assetId, complaint: "Servicing", odometerKm: null, promisedAt: null, assignedTo: null, notes: null, plateKey: "BA-1-PA-1", attributes: {}, customerId: "c-1", customerName: "Ram", customerPhone: "+9779800000011" },
});
const line = (id: string, jobId: string, price = 50000, qty = 2): QueueItem => ({
  ...base(),
  kind: "line.add",
  payload: { id, jobId, kind: "part", description: "Oil", qty, unitPricePaisa: price, position: 0 },
});
const status = (jobId: string, from: Job["status"], to: Job["status"]): QueueItem => ({ ...base(), kind: "job.status", payload: { jobId, from, to } });

const serverJob = (id: string, over: Partial<Job> = {}): Job => ({
  id, org_id: ORG, number: 7, status: "working", complaint: "Brakes", notes: null, odometer_km: null, promised_at: null, assigned_to: null,
  subtotal_paisa: 100000, discount_paisa: 10000, total_paisa: 90000, paid_paisa: 20000, balance_paisa: 70000, delivered_at: null, receipt_no: null,
  estimate_version: 2, approved_version: null, approved_at: null, approval_method: null, call_requested_at: null, asset: null, customer: null, ...over,
});
const row = (id: string, s: Job["status"] = "working"): JobListRow => ({
  id, number: 7, status: s, complaint: "Brakes", promised_at: null, total_paisa: 90000, estimate_version: 2, approved_version: null, approved_at: null,
  call_requested_at: null, asset: { identifier_key: "BA-2-CHA-2" }, customer: { name: "Sita" },
});

describe("uuidV4", () => {
  it("makes a valid v4 UUID", () => {
    const id = uuidV4(new Uint8Array(16).fill(255));
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });
});

describe("overlayJob", () => {
  it("shows an offline-made job with its waiting lines and status", () => {
    const items = [create("j1"), line("l1", "j1"), status("j1", "received", "working")];
    const j = overlayJob(null, "j1", items)!;
    expect(j.pending).toBe(true);
    expect(j.number).toBe(0);
    expect(j.status).toBe("working");
    expect(j.total_paisa).toBe(100000);
  });
  it("adds waiting lines to a server job's totals (discount and paid kept)", () => {
    const j = overlayJob(serverJob("j2"), "j2", [line("l2", "j2", 25000, 1)])!;
    expect(j.subtotal_paisa).toBe(125000);
    expect(j.total_paisa).toBe(115000);
    expect(j.balance_paisa).toBe(95000);
  });
  it("leaves a job without waiting changes alone", () => {
    const sj = serverJob("j3");
    expect(overlayJob(sj, "j3", [line("x", "other")])).toBe(sj);
  });
  it("failed changes are not shown as waiting", () => {
    const failed = { ...line("l4", "j4"), status: "failed" as const, error: "errors.job_closed" };
    expect(overlayJob(serverJob("j4"), "j4", [failed])!.total_paisa).toBe(90000);
  });
  it("null when the job is unknown", () => {
    expect(overlayJob(null, "nope", [])).toBeNull();
  });
});

describe("overlayLines / overlayOpenJobs", () => {
  it("appends waiting lines once", () => {
    const items = [line("l1", "j1")];
    expect(overlayLines([], "j1", items).map((l) => l.id)).toEqual(["l1"]);
    expect(overlayLines([{ id: "l1", kind: "part", description: "Oil", qty: 2, unit_price_paisa: 50000, line_total_paisa: 100000 }], "j1", items).length).toBe(1);
  });
  it("shows the part source of a waiting line; older waiting lines have none", () => {
    const withSource: QueueItem = { ...line("l5", "j5"), payload: { ...line("l5", "j5").payload, partSource: "local_seller", sellerName: "Shrestha Parts" } } as QueueItem;
    const [a, b] = overlayLines([], "j5", [withSource, line("l6", "j5")]);
    expect(a).toMatchObject({ part_source: "local_seller", seller_name: "Shrestha Parts", part_brand: null });
    expect(b).toMatchObject({ part_source: null, seller_name: null });
  });
  it("puts offline-made jobs on top and drops jobs delivered offline", () => {
    const items = [create("new1"), status("r2", "ready", "delivered"), line("l", "r1", 1000, 1)];
    const out = overlayOpenJobs([row("r1"), row("r2", "ready")], items, ORG);
    expect(out.map((r) => r.id)).toEqual(["new1", "r1"]);
    expect(out[1]!.total_paisa).toBe(91000);
    expect(out[0]!.pending).toBe(true);
  });
  it("only this garage's offline jobs", () => {
    expect(overlayOpenJobs([], [create("x")], "other-org")).toEqual([]);
  });
});

describe("vehicles added offline", () => {
  it("are found and listed", () => {
    const items = [vehicle("a-9")];
    expect(pendingVehicle(items, "a-9")?.name).toBe("Ram");
    expect(pendingVehicleRows(items, ORG)[0]!.asset_id).toBe("a-9");
  });
});

describe("dependentSeqs", () => {
  it("a failed vehicle takes its jobs and their lines with it", () => {
    const v = vehicle("a-5");
    const j = create("j5", "a-5");
    const l = line("l5", "j5");
    const other = line("lx", "jx");
    expect(dependentSeqs([v, j, l, other], v)).toEqual([j.seq, l.seq]);
  });
  it("a failed job takes its lines and status changes", () => {
    const j = create("j6");
    const l = line("l6", "j6");
    const s = status("j6", "received", "working");
    expect(dependentSeqs([j, l, s], j)).toEqual([l.seq, s.seq]);
  });
  it("a failed line takes nothing", () => {
    const l = line("l7", "j7");
    expect(dependentSeqs([l, status("j7", "working", "ready")], l)).toEqual([]);
  });
});

describe("hasPendingForJob", () => {
  it("new changes for a job wait behind its earlier ones", () => {
    expect(hasPendingForJob([status("j8", "received", "working")], "j8")).toBe(true);
    expect(hasPendingForJob([], "j8")).toBe(false);
  });
});
