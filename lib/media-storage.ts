// FloodPing — Report Media Storage
//
// DUAL MODE, matching lib/storage.ts: uploads go to Supabase Storage when
// configured, otherwise to public/uploads on local disk. The bucket is
// created automatically on first use if it doesn't exist yet.
//
// mediaPath format tells the two modes apart at read/delete time:
//   - Supabase: a full https:// public URL
//   - Local:    a "/uploads/<file>" relative path
// deleteReportMedia() branches on that prefix, so callers never need to
// know which backend originally stored a given file.

import fs from "node:fs/promises";
import path from "node:path";
import { getSupabaseAdmin, REPORT_MEDIA_BUCKET } from "./supabase";

const UPLOAD_DIR = path.join(process.cwd(), "public", "uploads");

let bucketEnsured = false;

async function ensureBucket(): Promise<void> {
  if (bucketEnsured) return;
  const supabase = getSupabaseAdmin();
  if (!supabase) return;
  try {
    const { data: buckets } = await supabase.storage.listBuckets();
    const exists = buckets?.some((b) => b.name === REPORT_MEDIA_BUCKET);
    if (!exists) {
      await supabase.storage.createBucket(REPORT_MEDIA_BUCKET, { public: true });
    }
  } catch {
    // If this fails (e.g. restrictive project settings), the upload call
    // below will also fail and saveReportMedia() falls back to local
    // disk — see supabase/schema.sql for how to create the bucket by hand.
  } finally {
    bucketEnsured = true;
  }
}

/**
 * Saves report media from an in-memory buffer. Returns a URL/path the
 * client can render directly with a plain <img>/<video> tag either way.
 */
export async function saveReportMedia(buffer: Buffer, filename: string, contentType: string): Promise<string> {
  const supabase = getSupabaseAdmin();

  if (supabase) {
    await ensureBucket();
    const { error } = await supabase.storage
      .from(REPORT_MEDIA_BUCKET)
      .upload(filename, buffer, { contentType, upsert: false });

    if (!error) {
      const { data } = supabase.storage.from(REPORT_MEDIA_BUCKET).getPublicUrl(filename);
      return data.publicUrl;
    }
    // Falls through to local disk on any Supabase Storage error.
  }

  await fs.mkdir(UPLOAD_DIR, { recursive: true });
  await fs.writeFile(path.join(UPLOAD_DIR, filename), buffer);
  return `/uploads/${filename}`;
}

/** Deletes a previously-saved media file, inferring the backend from the
 * path's shape. Used by the scheduled cleanup job — never throws, since a
 * cleanup pass should keep going even if one file is already gone. */
export async function deleteReportMedia(mediaPath: string): Promise<void> {
  try {
    if (mediaPath.startsWith("http")) {
      const supabase = getSupabaseAdmin();
      if (!supabase) return;
      const filename = mediaPath.split("/").pop();
      if (!filename) return;
      await supabase.storage.from(REPORT_MEDIA_BUCKET).remove([filename]);
    } else {
      const filename = mediaPath.replace(/^\/uploads\//, "");
      await fs.unlink(path.join(UPLOAD_DIR, filename));
    }
  } catch {
    // Already deleted, or transient error — a cleanup job shouldn't halt
    // on one bad file.
  }
}
