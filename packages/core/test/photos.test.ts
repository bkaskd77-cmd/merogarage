import { describe, expect, it } from "vitest";
import { COMPRESSION_STEPS, defaultPhotoKind, fitWithin, MAX_PHOTOS_PER_JOB, PHOTO_MAX_BYTES, photoPath } from "../src";

const ORG = "11111111-1111-4111-8111-111111111111";
const JOB = "22222222-2222-4222-8222-222222222222";
const PIC = "33333333-3333-4333-8333-333333333333";

describe("fitWithin", () => {
  it.each([
    [4000, 3000, 1280, 1280, 960],
    [3000, 4000, 1280, 960, 1280],
    [800, 600, 1280, 800, 600], // never upscales
    [1280, 1280, 1280, 1280, 1280],
    [5000, 2, 1280, 1280, 1], // never below 1 px
    [4032, 3024, 1024, 1024, 768],
  ])("%sx%s within %s → %sx%s", (w, h, max, ew, eh) => {
    expect(fitWithin(w, h, max)).toEqual({ width: ew, height: eh });
  });
  it("rejects nonsense sizes", () => {
    expect(() => fitWithin(0, 100, 1280)).toThrow();
    expect(() => fitWithin(100, -1, 1280)).toThrow();
  });
});

describe("compression steps", () => {
  it("get smaller and stay under the bucket limit target", () => {
    for (let i = 1; i < COMPRESSION_STEPS.length; i++) {
      expect(COMPRESSION_STEPS[i]!.maxSide).toBeLessThanOrEqual(COMPRESSION_STEPS[i - 1]!.maxSide);
      expect(COMPRESSION_STEPS[i]!.quality).toBeLessThanOrEqual(COMPRESSION_STEPS[i - 1]!.quality);
    }
    expect(PHOTO_MAX_BYTES).toBe(512_000);
    expect(MAX_PHOTOS_PER_JOB).toBe(20);
  });
});

describe("defaultPhotoKind", () => {
  it.each([
    ["received", "before"],
    ["working", "before"],
    ["waiting_parts", "before"],
    ["ready", "after"],
    ["delivered", "after"],
  ] as const)("%s → %s", (status, kind) => {
    expect(defaultPhotoKind(status)).toBe(kind);
  });
});

describe("photoPath (must match the storage rules: <garage>/<job>/<photo>.jpg)", () => {
  it("builds the path", () => {
    expect(photoPath(ORG, JOB, PIC)).toBe(`${ORG}/${JOB}/${PIC}.jpg`);
  });
  it("refuses anything that is not a uuid", () => {
    expect(() => photoPath("../evil", JOB, PIC)).toThrow();
    expect(() => photoPath(ORG, "x/y", PIC)).toThrow();
    expect(() => photoPath(ORG, JOB, "a.jpg")).toThrow();
  });
});
