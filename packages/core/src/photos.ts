import type { JobStatus } from "./jobs";

/**
 * Job photos (Step 3 Part C). Photos are shrunk on the phone before upload (about 300 KB),
 * stored in a private bucket at <garage id>/<job id>/<photo id>.jpg and shown only through
 * short-lived signed links. The storage rules in supabase/migrations/…_job_photos.sql rely on this path.
 */

export const PHOTO_KINDS = ["before", "after", "damage", "other"] as const;
export type PhotoKind = (typeof PHOTO_KINDS)[number];

export const MAX_PHOTOS_PER_JOB = 20;
/** Hard limit of the storage bucket. */
export const PHOTO_MAX_BYTES = 512_000;
/** What we aim for on the phone. */
export const PHOTO_TARGET_BYTES = 300_000;

/** Tried in order until the photo is small enough. */
export const COMPRESSION_STEPS: ReadonlyArray<{ maxSide: number; quality: number }> = [
  { maxSide: 1280, quality: 0.6 },
  { maxSide: 1024, quality: 0.5 },
  { maxSide: 800, quality: 0.45 },
];

/** Shrink to fit inside maxSide × maxSide, keeping the shape. Never enlarges. */
export function fitWithin(width: number, height: number, maxSide: number): { width: number; height: number } {
  if (!(width > 0 && height > 0 && maxSide > 0)) throw new Error("invalid size");
  const scale = Math.min(1, maxSide / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** Before work starts the photo is "before"; once the job is ready it's "after". */
export function defaultPhotoKind(status: JobStatus): PhotoKind {
  return status === "ready" || status === "delivered" ? "after" : "before";
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function photoPath(orgId: string, jobId: string, photoId: string): string {
  if (![orgId, jobId, photoId].every((x) => UUID.test(x))) throw new Error("invalid id");
  return `${orgId}/${jobId}/${photoId}.jpg`;
}
