import "react-native-get-random-values";
import {
  COMPRESSION_STEPS,
  defaultPhotoKind,
  fitWithin,
  PHOTO_MAX_BYTES,
  PHOTO_TARGET_BYTES,
  photoPath,
  type JobStatus,
  type PhotoKind,
} from "@garage/core";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";
import { supabase } from "./supabase";
import { cached } from "./net";

/** Job photos: pick → shrink on the phone (about 300 KB) → private bucket → short-lived signed links. */

const BUCKET = "job-photos";
const SIGNED_URL_SECONDS = 600;

export type JobPhoto = { id: string; storage_path: string; kind: PhotoKind; created_at: string; url: string | null };

async function listJobPhotosLive(jobId: string): Promise<JobPhoto[]> {
  const { data, error } = await supabase
    .from("job_photos")
    .select("id, storage_path, kind, created_at")
    .eq("job_id", jobId)
    .order("created_at")
    .range(0, 19);
  if (error) throw error;
  const rows = (data ?? []) as Omit<JobPhoto, "url">[];
  if (rows.length === 0) return [];
  const { data: signed } = await supabase.storage.from(BUCKET).createSignedUrls(rows.map((r) => r.storage_path), SIGNED_URL_SECONDS);
  const byPath = new Map((signed ?? []).map((s) => [s.path, s.signedUrl]));
  return rows.map((r) => ({ ...r, url: byPath.get(r.storage_path) ?? null }));
}

export type PickResult = { uri: string; width: number; height: number } | "denied" | null;

export async function pickPhoto(source: "camera" | "library"): Promise<PickResult> {
  if (source === "camera") {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) return "denied";
  }
  const options: ImagePicker.ImagePickerOptions = { mediaTypes: ["images"], quality: 1, exif: false, allowsEditing: false };
  const res = source === "camera" ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
  const asset = res.canceled ? null : res.assets[0];
  return asset ? { uri: asset.uri, width: asset.width, height: asset.height } : null;
}

/** Shrink until it's about 300 KB (never above the 500 KB bucket limit). Location data is dropped. */
async function shrink(img: { uri: string; width: number; height: number }) {
  let last: { data: ArrayBuffer; width: number; height: number } | null = null;
  for (const step of COMPRESSION_STEPS) {
    const size = fitWithin(img.width, img.height, step.maxSide);
    const ctx = ImageManipulator.manipulate(img.uri);
    ctx.resize(size);
    const ref = await ctx.renderAsync();
    const out = await ref.saveAsync({ compress: step.quality, format: SaveFormat.JPEG });
    const data = await (await fetch(out.uri)).arrayBuffer();
    last = { data, width: out.width, height: out.height };
    if (data.byteLength <= PHOTO_TARGET_BYTES) break;
  }
  if (!last || last.data.byteLength > PHOTO_MAX_BYTES) throw new Error("photo_too_big");
  return last;
}

function uuidv4(): string {
  const b = new Uint8Array(16);
  crypto.getRandomValues(b);
  b[6] = (b[6]! & 0x0f) | 0x40;
  b[8] = (b[8]! & 0x3f) | 0x80;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/** kind: from the delivery screen a photo is always "after", whatever the status still says. */
export async function uploadJobPhoto(
  job: { id: string; org_id: string; status: JobStatus },
  img: { uri: string; width: number; height: number },
  kind: PhotoKind = defaultPhotoKind(job.status),
) {
  const small = await shrink(img);
  const path = photoPath(job.org_id, job.id, uuidv4());
  const up = await supabase.storage.from(BUCKET).upload(path, small.data, { contentType: "image/jpeg", upsert: false });
  if (up.error) throw up.error;
  const { error } = await supabase.from("job_photos").insert({
    job_id: job.id,
    org_id: job.org_id,
    storage_path: path,
    kind,
    width: small.width,
    height: small.height,
    bytes: small.data.byteLength,
  });
  if (error) {
    await supabase.storage.from(BUCKET).remove([path]); // don't leave an orphan file
    throw error;
  }
}

export async function deleteJobPhoto(photo: Pick<JobPhoto, "id" | "storage_path">) {
  const rm = await supabase.storage.from(BUCKET).remove([photo.storage_path]);
  if (rm.error) throw rm.error;
  const { error } = await supabase.from("job_photos").delete().eq("id", photo.id);
  if (error) throw error;
}

// Read through the phone's saved copy (offline: last saved answer).
export const listJobPhotos = (jobId: string): Promise<JobPhoto[]> => cached(`job.photos:${jobId}`, () => listJobPhotosLive(jobId), (rows) => rows.map((r) => ({ ...r, url: null })));
