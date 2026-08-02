# FloodPing — Lagos Flood Intelligence

Live, explainable flood intelligence for Lagos roads. Ask "Is Agege
flooded?", check the live map, report what you're seeing, and get alerts —
all built from real live weather data, a transparent rule-based confidence
engine, and an AI layer that only *explains* evidence, never invents it.

Route planning/directions are intentionally **out of scope** for this MVP
(Amendment A001 in the handbook) — FloodPing tells you flood status, not
how to drive somewhere.

## Run it

```bash
npm install
npm run dev
```

Open **http://localhost:3000**. Allow location when prompted (or tap
"Continue without location") and try the search bar: *"Is Agege flooded?"*,
*"Any floods near me?"*, *"I want to report flooding"*.

For a production-like run:

```bash
npm run build
npm run start
```

## Environment variables

Already filled in for you in `.env.local` (gitignored — never commit it).
See `.env.example` for the template.

| Variable | Used for |
|---|---|
| `GROQ_API_KEY` | AI explanation layer + soft-signal photo verification (Groq) |
| `ORS_API_KEY` | Geocoding only (place name → coordinates) — **not** routing |
| `SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY` | Optional — Postgres + Storage backend (see below) |
| `CRON_SECRET` / `MEDIA_RETENTION_DAYS` | Optional — scheduled media cleanup (see below) |

**Security note:** the keys currently in `.env.local` were shared in plain
text during setup. Since they've passed through a chat transcript, it's
good practice to rotate/regenerate them from the Groq and OpenRouteService
consoles before relying on this in anything beyond local testing.

Optional overrides (Groq's free-tier model lineup changes on short notice —
see [console.groq.com/docs/deprecations](https://console.groq.com/docs/deprecations)):

```bash
GROQ_CLASSIFY_MODEL=openai/gpt-oss-20b
GROQ_EXPLAIN_MODEL=openai/gpt-oss-120b
GROQ_VISION_MODEL=qwen/qwen3.6-27b
```

## Optional: Supabase (Postgres + Storage)

Without Supabase configured, FloodPing automatically uses local JSON files
and local disk uploads — zero setup, works immediately. Configuring
Supabase upgrades storage with **no other code changes**; every read/write
in `lib/storage.ts` and `lib/media-storage.ts` tries Supabase first and
only falls back to local files if it's unset or a call errors.

1. In your Supabase project's SQL Editor, run `supabase/schema.sql` once
   (creates the `reports`, `feedback`, `weather_cache` tables with RLS
   locked to service_role only).
2. Add to `.env.local`:
   ```
   SUPABASE_URL=https://your-project.supabase.co
   SUPABASE_SERVICE_ROLE_KEY=your_service_role_key
   ```
3. That's it — restart the dev server. The `report-media` Storage bucket
   is created automatically on first photo/video upload (public read, so
   uploaded evidence displays back in the app). If bucket auto-creation
   ever fails (restrictive project settings), create it by hand:
   Dashboard → Storage → New bucket → `report-media` → Public: on.

The service_role key bypasses Row Level Security and must stay
server-only — it's never sent to the browser anywhere in this codebase.

## Optional: scheduled media cleanup

Report photos/videos accumulate forever with no cleanup by default — real
storage growth over time, whether local disk or Supabase Storage. The
`/api/cron/cleanup-media` endpoint deletes media older than
`MEDIA_RETENTION_DAYS` (default 7) while **keeping the report row itself**
(it's tiny text, and stops influencing live confidence after a few hours
anyway — only the files are deleted).

1. Set a long random `CRON_SECRET` in your environment.
2. Trigger it on a schedule, any of:
   - **VPS cron**: `0 3 * * * curl -fsS -X POST https://yourapp.com/api/cron/cleanup-media -H "Authorization: Bearer $CRON_SECRET"`
   - **GitHub Actions**: `.github/workflows/cleanup-media.yml` is included — just add the `APP_URL` and `CRON_SECRET` repo secrets
   - **Vercel Cron**: add a `vercel.json` with a `crons` entry pointing at the same path

Without `CRON_SECRET` set, the endpoint refuses every request rather than
silently no-op'ing — you'll know immediately if it's misconfigured.



- **Live weather** — real Open-Meteo calls (no key needed) for every
  monitored road, batched into one request, cached 5 minutes, with a
  persisted last-known-good fallback if Open-Meteo is briefly down.
- **AI search, embedded in the home screen** — the "Ask about any road…"
  bar hits `/api/chat`, which cache-first matches known roads, falls back
  to Groq only to extract a place name or classify intent (general
  question / "floods near me" / "I want to report" / a specific road),
  then geocodes unrecognized Lagos places via OpenRouteService. The AI
  never decides flood status — it only explains evidence FloodPing's own
  rule engine (`lib/confidence.ts`) already computed, and it structurally
  cannot suggest a route (it's never given route/road-network data).
- **Community reports** — GPS + one photo *or* one video (size/type
  validated), stored on disk, immediately folded into that road's live
  confidence.
- **Soft-signal photo verification** — an uploaded photo is optionally
  checked by a vision-capable Groq model for whether it looks like
  flooding. This is **never a gate**: the report is stored and counted
  either way. A "doesn't look like flooding" read only *down-weights* that
  report's influence on the confidence score (more so the more confident
  the model was) — it can never zero it out, and the result is always
  shown back to the submitter, not hidden. Vision models are genuinely
  unreliable at this specific judgment call, so treating them as
  authoritative would make FloodPing confidently wrong sometimes — the one
  thing the whole product exists to avoid.
- **Live map** — Leaflet + OpenStreetMap, color-coded by status, plus your
  live position.
- **Alerts** — derived live from the same evidence engine, with an "All
  Lagos" / "Nearby" toggle (distance-sorted once you share your location).
- **Broadcast** — a global watcher (mounted in the root layout, so it
  keeps working no matter which tab you're on) polls alerts every 2
  minutes and fires real browser Notifications for roads that newly become
  VALIDATING/CONFIRMED, once you opt in. This is a genuine **foreground**
  broadcast, not background push — a fully closed tab won't be woken. See
  "Roadmap" below for what full push would take.
- **Feedback** — 👍/👎 on every AI answer and hotspot card, plus a general
  feedback page.

## Honest simplifications vs. the full handbook

The handbook (Parts I–VII) specifies PostgreSQL+PostGIS, Redis, Supabase
Storage, Celery workers, WebSockets, and a full event-lifecycle/validation-
cycle/trust-score system. This build ships without provisioned cloud
infrastructure, so:

- **Storage** is dual-mode (`lib/storage.ts`, `lib/media-storage.ts`): real
  Postgres + Storage via Supabase if you configure it, JSON files + local
  disk otherwise. Neither is mock data — both are genuine persistence, the
  JSON path just doesn't scale past one instance/persistent disk.
- **Caching/rate-limiting** are in-process (5-minute weather cache,
  sliding-window rate limits), not Redis. Fine for one instance; move to
  Upstash Redis if you scale to multiple.
- **No system-initiated validation requests.** The handbook's Validation
  Agent actively pushes "are you near X — is it flooding?" prompts to
  specific nearby devices when a road enters WATCHING, on a retry schedule
  (immediate → 20min → 45min → 90min, max 4 cycles). **This build doesn't
  do that.** What exists is the reverse: reporting is entirely
  user-initiated (someone opens the Report screen because they chose to),
  and Broadcast is one-way (FYI notifications about confirmed/validating
  roads, not requests for confirmation). Building the real thing would
  need: (a) a device-location registry — tracking where anonymous devices
  are over time, which is a materially bigger privacy commitment than the
  current one-off "check my location for this search" flow, deserving an
  explicit opt-in of its own; (b) real push infrastructure (VAPID keys +
  a subscriptions table); (c) a validation-cycle scheduler, which the
  cron-endpoint pattern used for media cleanup could reasonably extend to.
  Flagging this clearly rather than quietly shipping something that only
  looks like the spec.
- **Alerts** are computed live from current road state on every request,
  not a persisted event-lifecycle table with PREDICTED→WATCHING→
  VALIDATING→CONFIRMED→RESOLVED transitions and scheduled validation
  cycles. The status math still models that same idea (see
  `lib/confidence.ts`), just without the background scheduler.
- **No accounts, ever** (by design, per the handbook) — an anonymous UUID
  in `localStorage` per browser.
- **No offline background sync** — there's a minimal offline app-shell
  service worker (`public/sw.js`) that lets the shell open while offline,
  but it explicitly never caches `/api/*` — flood data must always be
  live, never stale-cached.

## Roadmap if you outgrow this

- ~~Swap `lib/storage.ts` for a Postgres/PostGIS repository~~ — done, see
  "Optional: Supabase" above. Still outstanding: proper PostGIS geospatial
  types/indexes if the hotspot list grows well past a few dozen roads (the
  current haversine-in-JS math is fine at this scale, not at thousands).
- Swap the in-memory weather cache/rate-limiter for Upstash Redis if you
  run more than one instance.
- Build the real Validation Agent (system-initiated confirmation
  requests to nearby devices) — see the honesty note above for what that
  actually requires: a location-tracking opt-in, push infra, and a
  scheduler.
- Add a real push backend more generally (`web-push` + VAPID keys) so
  Broadcast works with the app fully closed, not just foreground.
- Re-enable the Route Planner (`ENABLE_ROUTE_PLANNER` style flag) once
  you're past MVP — the architecture deliberately doesn't require touching
  the prediction/confidence/reporting code to do that.
