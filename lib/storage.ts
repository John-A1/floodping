// FloodPing — Persistence Layer
//
// DUAL MODE: if SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY are set, every
// function here talks to Postgres via Supabase. If not, it transparently
// falls back to the original JSON-file store — real, working, on-disk
// persistence, just not built for scale or multiple instances. This means
// the app works out of the box with zero setup, and upgrades to a real
// database the moment you configure Supabase, with no other code changes.
//
// A Supabase call that errors (network blip, RLS misconfig, etc.) also
// falls back to the JSON file for that one request rather than failing —
// consistent with the rest of FloodPing's "degrade, don't crash" design.

import fs from "node:fs";
import path from "node:path";
import { getSupabaseAdmin } from "./supabase";
import { deleteReportMedia } from "./media-storage";

const DATA_DIR = path.join(process.cwd(), "data");
const REPORTS_FILE = path.join(DATA_DIR, "reports.json");
const FEEDBACK_FILE = path.join(DATA_DIR, "feedback.json");
const WEATHER_CACHE_FILE = path.join(DATA_DIR, "weather-cache.json");

export type ReportType = "ROAD_DRY" | "MINOR_FLOOD" | "MODERATE_FLOOD" | "SEVERE_FLOOD";

export type MediaVerification = {
  // Soft signal only — see lib/groq.ts. Never used to silently accept or
  // discard a report; always surfaced as evidence.
  looksLikeFlood: boolean;
  aiConfidence: "low" | "medium" | "high";
  note: string;
} | null;

export type ReportRecord = {
  id: string;
  roadId: string | null;
  distanceKm: number | null;
  /** GPS accuracy in meters at time of capture, when the browser reports
   * one (0 means the user manually placed the pin — treat as exact).
   * Null means unknown (older records, or a browser that didn't report
   * it). Always shown to viewers rather than presenting a coordinate as
   * if it were exact — see components/LocationConfirmMap.tsx. */
  accuracyM: number | null;
  lat: number;
  lng: number;
  reportType: ReportType;
  notes: string | null;
  mediaPath: string | null;
  mediaType: "photo" | "video" | null;
  mediaVerification: MediaVerification;
  deviceId: string;
  createdAt: string;
};

export type FeedbackRecord = {
  id: string;
  responseId: string;
  feedbackType: "positive" | "negative";
  reason: string | null;
  deviceId: string;
  createdAt: string;
};

// ── local JSON fallback helpers ──────────────────────────────────────────

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
}

function readJson<T>(file: string, fallback: T): T {
  try {
    ensureDataDir();
    if (!fs.existsSync(file)) return fallback;
    const raw = fs.readFileSync(file, "utf-8");
    if (!raw.trim()) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson<T>(file: string, data: T) {
  try {
    ensureDataDir();
    const tmp = `${file}.tmp-${process.pid}`;
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2), "utf-8");
    fs.renameSync(tmp, file);
  } catch {
    // Swallow write failures (e.g. read-only filesystem) — FloodPing must
    // keep serving live weather-derived intelligence regardless.
  }
}

// ── row <-> camelCase mapping (Supabase uses snake_case columns) ────────

type ReportRow = {
  id: string;
  road_id: string | null;
  distance_km: number | null;
  accuracy_m: number | null;
  lat: number;
  lng: number;
  report_type: ReportType;
  notes: string | null;
  media_path: string | null;
  media_type: "photo" | "video" | null;
  media_verification: MediaVerification;
  device_id: string;
  created_at: string;
};

function reportFromRow(r: ReportRow): ReportRecord {
  return {
    id: r.id,
    roadId: r.road_id,
    distanceKm: r.distance_km,
    accuracyM: r.accuracy_m,
    lat: r.lat,
    lng: r.lng,
    reportType: r.report_type,
    notes: r.notes,
    mediaPath: r.media_path,
    mediaType: r.media_type,
    mediaVerification: r.media_verification,
    deviceId: r.device_id,
    createdAt: r.created_at,
  };
}

function reportToRow(r: ReportRecord): ReportRow {
  return {
    id: r.id,
    road_id: r.roadId,
    distance_km: r.distanceKm,
    accuracy_m: r.accuracyM,
    lat: r.lat,
    lng: r.lng,
    report_type: r.reportType,
    notes: r.notes,
    media_path: r.mediaPath,
    media_type: r.mediaType,
    media_verification: r.mediaVerification,
    device_id: r.deviceId,
    created_at: r.createdAt,
  };
}

type FeedbackRow = {
  id: string;
  response_id: string;
  feedback_type: "positive" | "negative";
  reason: string | null;
  device_id: string;
  created_at: string;
};

function feedbackFromRow(r: FeedbackRow): FeedbackRecord {
  return {
    id: r.id,
    responseId: r.response_id,
    feedbackType: r.feedback_type,
    reason: r.reason,
    deviceId: r.device_id,
    createdAt: r.created_at,
  };
}

function feedbackToRow(r: FeedbackRecord): FeedbackRow {
  return {
    id: r.id,
    response_id: r.responseId,
    feedback_type: r.feedbackType,
    reason: r.reason,
    device_id: r.deviceId,
    created_at: r.createdAt,
  };
}

// ── reports ───────────────────────────────────────────────────────────

export async function getReports(): Promise<ReportRecord[]> {
  const supabase = getSupabaseAdmin();
  if (supabase) {
    const { data, error } = await supabase
      .from("reports")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(500);
    if (!error && data) return (data as ReportRow[]).map(reportFromRow);
    // Falls through to the JSON file on any Supabase error.
  }
  return readJson<ReportRecord[]>(REPORTS_FILE, []);
}

export async function addReport(report: ReportRecord): Promise<ReportRecord> {
  const supabase = getSupabaseAdmin();
  if (supabase) {
    const { error } = await supabase.from("reports").insert(reportToRow(report));
    if (!error) return report;
    // Falls through to the JSON file on any Supabase error.
  }
  const reports = readJson<ReportRecord[]>(REPORTS_FILE, []);
  reports.push(report);
  writeJson(REPORTS_FILE, reports.slice(-500));
  return report;
}

// ── feedback ──────────────────────────────────────────────────────────

export async function getFeedback(): Promise<FeedbackRecord[]> {
  const supabase = getSupabaseAdmin();
  if (supabase) {
    const { data, error } = await supabase
      .from("feedback")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(2000);
    if (!error && data) return (data as FeedbackRow[]).map(feedbackFromRow);
  }
  return readJson<FeedbackRecord[]>(FEEDBACK_FILE, []);
}

export async function addFeedback(entry: FeedbackRecord): Promise<FeedbackRecord> {
  const supabase = getSupabaseAdmin();
  if (supabase) {
    const { error } = await supabase.from("feedback").insert(feedbackToRow(entry));
    if (!error) return entry;
  }
  const all = readJson<FeedbackRecord[]>(FEEDBACK_FILE, []);
  all.push(entry);
  writeJson(FEEDBACK_FILE, all.slice(-2000));
  return entry;
}

// ── weather cache (last-known-good snapshot fallback) ───────────────────

export async function getWeatherCache(): Promise<{ savedAt: string; data: Record<string, unknown> } | null> {
  const supabase = getSupabaseAdmin();
  if (supabase) {
    const { data, error } = await supabase.from("weather_cache").select("*").eq("id", "latest").maybeSingle();
    if (!error && data) return { savedAt: data.saved_at as string, data: data.data as Record<string, unknown> };
  }
  return readJson(WEATHER_CACHE_FILE, null as unknown as { savedAt: string; data: Record<string, unknown> } | null);
}

export async function setWeatherCache(data: Record<string, unknown>) {
  const supabase = getSupabaseAdmin();
  if (supabase) {
    const { error } = await supabase
      .from("weather_cache")
      .upsert({ id: "latest", data, saved_at: new Date().toISOString() });
    if (!error) return;
  }
  writeJson(WEATHER_CACHE_FILE, { savedAt: new Date().toISOString(), data });
}

// River discharge (GloFAS) last-known-good snapshot — reuses the same
// weather_cache table/file with a distinct row id, since it's the same
// "cache a JSON blob with a timestamp" shape.
const DISCHARGE_CACHE_FILE = path.join(DATA_DIR, "discharge-cache.json");

export async function getDischargeCache(): Promise<{ savedAt: string; data: Record<string, unknown> } | null> {
  const supabase = getSupabaseAdmin();
  if (supabase) {
    const { data, error } = await supabase.from("weather_cache").select("*").eq("id", "discharge-latest").maybeSingle();
    if (!error && data) return { savedAt: data.saved_at as string, data: data.data as Record<string, unknown> };
  }
  return readJson(DISCHARGE_CACHE_FILE, null as unknown as { savedAt: string; data: Record<string, unknown> } | null);
}

export async function setDischargeCache(data: Record<string, unknown>) {
  const supabase = getSupabaseAdmin();
  if (supabase) {
    const { error } = await supabase
      .from("weather_cache")
      .upsert({ id: "discharge-latest", data, saved_at: new Date().toISOString() });
    if (!error) return;
  }
  writeJson(DISCHARGE_CACHE_FILE, { savedAt: new Date().toISOString(), data });
}

// ── scheduled media cleanup (see app/api/cron/cleanup-media/route.ts) ───
//
// Deletes only MEDIA FILES older than `retentionDays` — the report rows
// themselves stay (they're tiny, and older reports have zero influence on
// current confidence anyway; only the photo/video files consume real
// storage). Works against whichever backend is active.

export async function cleanupOldReportMedia(retentionDays: number): Promise<{ cleaned: number }> {
  const cutoff = new Date(Date.now() - retentionDays * 24 * 60 * 60 * 1000).toISOString();
  const supabase = getSupabaseAdmin();
  let cleaned = 0;

  if (supabase) {
    const { data, error } = await supabase
      .from("reports")
      .select("id, media_path")
      .lt("created_at", cutoff)
      .not("media_path", "is", null);

    if (!error && data) {
      for (const row of data as { id: string; media_path: string | null }[]) {
        if (row.media_path) await deleteReportMedia(row.media_path);
        const { error: updateError } = await supabase
          .from("reports")
          .update({ media_path: null, media_type: null, media_verification: null })
          .eq("id", row.id);
        if (!updateError) cleaned += 1;
      }
    }
    return { cleaned };
  }

  const reports = readJson<ReportRecord[]>(REPORTS_FILE, []);
  let changed = false;
  for (const r of reports) {
    if (r.mediaPath && new Date(r.createdAt).getTime() < new Date(cutoff).getTime()) {
      await deleteReportMedia(r.mediaPath);
      r.mediaPath = null;
      r.mediaType = null;
      r.mediaVerification = null;
      changed = true;
      cleaned += 1;
    }
  }
  if (changed) writeJson(REPORTS_FILE, reports);
  return { cleaned };
}
