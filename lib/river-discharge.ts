// FloodPing — River Discharge (Open-Meteo Flood API / GloFAS)
//
// A second, independent free data source alongside the rainfall-based
// Open-Meteo Weather API — useful because a lot of real Lagos flooding is
// driven by river/lagoon overflow (e.g. Oyan Dam releases affecting
// Ikorodu/Isheri), not just local rainfall.
//
// HONEST NOTE ON NiMet/NIHSA: both were investigated and neither exposes
// a free, real-time public API as of this writing. NiMet's public data
// access is a paid manual request form (nimet.gov.ng/datarequest, cart +
// invoice, no live endpoint). NIHSA has a browsable flood-risk dashboard
// (nihsa.gov.ng/flood-forecast-dashboard) but no documented API behind
// it — scraping an undocumented endpoint would be fragile and outside
// what this app should rely on. This module is the closest genuinely
// free, live, no-key alternative: real satellite/model-derived river
// discharge from the Global Flood Awareness System, via the same
// provider already used for weather.
//
// Treated as a SOFT, secondary signal in the confidence engine — the
// 5km grid resolution means the "nearest river" isn't always the right
// one for a given road, so this nudges risk and adds evidence, it never
// drives status on its own.

import { LAGOS_ROADS, RoadSegment } from "./roads";
import { getDischargeCache, setDischargeCache } from "./storage";

const FLOOD_API_URL = "https://flood-api.open-meteo.com/v1/flood";

export type RiverDischarge = {
  roadId: string;
  ok: boolean;
  currentM3s: number | null;
  normalM3s: number | null; // long-term median for this location/day
  anomalyRatio: number | null; // current / normal; notably elevated above ~1.5
};

async function fetchAllRiverDischarge(): Promise<Record<string, RiverDischarge>> {
  const lats = LAGOS_ROADS.map((r) => r.lat).join(",");
  const lngs = LAGOS_ROADS.map((r) => r.lng).join(",");

  const result: Record<string, RiverDischarge> = {};
  for (const road of LAGOS_ROADS) {
    result[road.id] = { roadId: road.id, ok: false, currentM3s: null, normalM3s: null, anomalyRatio: null };
  }

  try {
    const url = `${FLOOD_API_URL}?latitude=${lats}&longitude=${lngs}&daily=river_discharge,river_discharge_median&forecast_days=1&past_days=0`;
    const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error(`Flood API responded ${res.status}`);
    const data = await res.json();
    const items: unknown[] = Array.isArray(data) ? data : [data];

    items.forEach((item, i) => {
      const road: RoadSegment | undefined = LAGOS_ROADS[i];
      if (!road) return;
      const daily = (item as { daily?: { river_discharge?: number[]; river_discharge_median?: number[] } })?.daily;
      const current = daily?.river_discharge?.[0];
      const normal = daily?.river_discharge_median?.[0];
      if (typeof current === "number" && typeof normal === "number" && normal > 0) {
        result[road.id] = {
          roadId: road.id,
          ok: true,
          currentM3s: current,
          normalM3s: normal,
          anomalyRatio: current / normal,
        };
      }
    });
  } catch {
    // Falls through — result stays all not-ok, handled by the cache
    // fallback below.
  }

  return result;
}

const CACHE_TTL_MS = 15 * 60 * 1000; // river levels change slowly — cache longer than weather
let memoryCache: { data: Record<string, RiverDischarge>; expiresAt: number } | null = null;

export async function getRiverDischargeSnapshot(): Promise<Record<string, RiverDischarge>> {
  const now = Date.now();
  if (memoryCache && memoryCache.expiresAt > now) return memoryCache.data;

  const live = await fetchAllRiverDischarge();
  const anyOk = Object.values(live).some((d) => d.ok);

  if (anyOk) {
    memoryCache = { data: live, expiresAt: now + CACHE_TTL_MS };
    await setDischargeCache(live as unknown as Record<string, unknown>);
    return live;
  }

  const cached = await getDischargeCache();
  if (cached?.data) {
    const stale = cached.data as unknown as Record<string, RiverDischarge>;
    memoryCache = { data: stale, expiresAt: now + 5 * 60 * 1000 };
    return stale;
  }

  memoryCache = { data: live, expiresAt: now + 5 * 60 * 1000 };
  return live;
}
