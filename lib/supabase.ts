// FloodPing — Supabase admin client (SERVER-ONLY)
//
// This uses the service_role key, which bypasses Row Level Security. It
// must never be imported into a "use client" component or exposed to the
// browser — every file that imports this is a Route Handler or a
// server-only lib module.
//
// FloodPing works with or without Supabase configured: if SUPABASE_URL /
// SUPABASE_SERVICE_ROLE_KEY are missing, getSupabaseAdmin() returns null
// and every caller (see lib/storage.ts, lib/media-storage.ts) falls back
// to local JSON-file / disk storage instead. Nothing here ever throws for
// a missing config — that's a deliberate "degrade, don't crash" choice
// consistent with the rest of the app.

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

let cached: SupabaseClient | null | undefined;

export function getSupabaseAdmin(): SupabaseClient | null {
  if (cached !== undefined) return cached;

  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !key) {
    cached = null;
    return cached;
  }

  cached = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return cached;
}

export const REPORT_MEDIA_BUCKET = "report-media";
