-- FloodPing — Supabase schema
--
-- Run this ONCE in your Supabase project's SQL Editor (Dashboard →
-- SQL Editor → New query → paste → Run). Safe to re-run: every statement
-- is idempotent (IF NOT EXISTS / DROP POLICY IF EXISTS).
--
-- FloodPing only ever talks to Supabase from the server using the
-- service_role key, which bypasses Row Level Security entirely. RLS is
-- still enabled below with NO policies granted to anon/authenticated —
-- defense in depth, in case the anon key is ever accidentally used from
-- the browser, it gets zero access to these tables.

create extension if not exists pgcrypto; -- for gen_random_uuid()

-- ── reports ─────────────────────────────────────────────────────────────
create table if not exists reports (
  id uuid primary key default gen_random_uuid(),
  road_id text,
  distance_km numeric,
  accuracy_m numeric,
  lat double precision not null,
  lng double precision not null,
  report_type text not null check (report_type in ('ROAD_DRY', 'MINOR_FLOOD', 'MODERATE_FLOOD', 'SEVERE_FLOOD')),
  notes text,
  media_path text,
  media_type text check (media_type in ('photo', 'video')),
  media_verification jsonb,
  device_id text not null,
  created_at timestamptz not null default now()
);

-- Safe to run against a database that already has this table from
-- before accuracy_m existed — adds the column without erroring.
alter table reports add column if not exists accuracy_m numeric;

create index if not exists reports_road_id_created_at_idx on reports (road_id, created_at desc);
create index if not exists reports_created_at_idx on reports (created_at desc);
-- Used by the media-cleanup job to find old reports that still have media.
create index if not exists reports_media_cleanup_idx on reports (created_at) where media_path is not null;

alter table reports enable row level security;
drop policy if exists "service role only" on reports;
-- No policy is created for anon/authenticated on purpose — only the
-- service_role key (used exclusively server-side) can read/write here.

-- ── feedback ────────────────────────────────────────────────────────────
create table if not exists feedback (
  id uuid primary key default gen_random_uuid(),
  response_id text not null,
  feedback_type text not null check (feedback_type in ('positive', 'negative')),
  reason text,
  device_id text not null,
  created_at timestamptz not null default now()
);

create index if not exists feedback_created_at_idx on feedback (created_at desc);

alter table feedback enable row level security;
drop policy if exists "service role only" on feedback;

-- ── weather_cache ───────────────────────────────────────────────────────
-- Singleton row (id = 'latest') holding the last-known-good Open-Meteo
-- snapshot, used only as a graceful-degradation fallback if a live
-- request fails. See lib/weather.ts.
create table if not exists weather_cache (
  id text primary key,
  data jsonb not null,
  saved_at timestamptz not null default now()
);

alter table weather_cache enable row level security;
drop policy if exists "service role only" on weather_cache;

-- ── Storage bucket for report media ───────────────────────────────────
-- FloodPing's code (lib/media-storage.ts) will auto-create this bucket on
-- first upload if it doesn't exist yet, using the service_role key. If
-- that ever fails (e.g. restrictive project settings), create it manually
-- instead: Dashboard → Storage → New bucket → name "report-media" →
-- Public bucket: ON. Public read is intentional — report photos are
-- displayed back in the app (report confirmation, evidence lists).
