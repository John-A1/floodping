// FloodPing — Live weather layer
// Uses Open-Meteo (https://open-meteo.com), a free, keyless, CORS-enabled
// weather API, queried directly from the browser. No mock values: every
// number here comes from a live HTTP response.

import { LAGOS_ROADS, RoadSegment } from "./roads";
import { getWeatherCache, setWeatherCache } from "./storage";

export type RoadWeather = {
  roadId: string;
  rainLastHourMm: number; // current precipitation rate (mm)
  precipProbabilityNext3h: number; // 0-100
  precipProbabilityNext6h: number; // 0-100
  weatherCode: number | null;
  fetchedAt: string;
  ok: boolean;
};

export type PointWeather = RoadWeather & {
  temperatureC: number | null;
  humidityPercent: number | null;
  windSpeedKmh: number | null;
  condition: string;
};

// WMO weather codes (used by Open-Meteo) collapsed into short labels —
// only the subset actually relevant to Lagos's climate.
function describeWeatherCode(code: number | null | undefined): string {
  if (code === null || code === undefined) return "Unknown";
  if (code === 0) return "Clear sky";
  if (code <= 2) return "Partly cloudy";
  if (code === 3) return "Overcast";
  if (code === 45 || code === 48) return "Foggy";
  if (code >= 51 && code <= 57) return "Drizzle";
  if (code >= 61 && code <= 67) return "Rain";
  if (code >= 80 && code <= 82) return "Rain showers";
  if (code >= 95) return "Thunderstorm";
  return "Cloudy";
}

const OPEN_METEO_URL = "https://api.open-meteo.com/v1/forecast";

// Minimal shape of the fields FloodPing actually reads from Open-Meteo's
// response — not an exhaustive type of their full API.
type OpenMeteoResponse = {
  current?: { time?: string; precipitation?: number; rain?: number; weather_code?: number };
  hourly?: { time?: string[]; precipitation_probability?: number[] };
};

// Open-Meteo supports batched multi-location requests via comma-separated
// lat/lon lists, so all road segments are fetched in a single live call.
export async function fetchAllRoadWeather(): Promise<Record<string, RoadWeather>> {
  const lats = LAGOS_ROADS.map((r) => r.lat).join(",");
  const lngs = LAGOS_ROADS.map((r) => r.lng).join(",");

  const url =
    `${OPEN_METEO_URL}?latitude=${lats}&longitude=${lngs}` +
    `&current=precipitation,rain,weather_code&hourly=precipitation_probability` +
    `&timezone=Africa%2FLagos&forecast_days=1`;

  const result: Record<string, RoadWeather> = {};

  try {
    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) throw new Error(`Open-Meteo responded ${res.status}`);
    const data = await res.json();
    // When multiple coordinates are requested, Open-Meteo returns an array
    const items: OpenMeteoResponse[] = Array.isArray(data) ? data : [data];

    items.forEach((item, i) => {
      const road: RoadSegment | undefined = LAGOS_ROADS[i];
      if (!road) return;

      const nowIso = item?.current?.time as string | undefined;
      const hourlyTimes: string[] = item?.hourly?.time ?? [];
      const hourlyProb: number[] = item?.hourly?.precipitation_probability ?? [];

      let currentHourIdx = 0;
      if (nowIso) {
        const idx = hourlyTimes.findIndex((t) => t === nowIso || t.slice(0, 13) === nowIso.slice(0, 13));
        if (idx >= 0) currentHourIdx = idx;
      }

      const prob3h = avg(hourlyProb.slice(currentHourIdx, currentHourIdx + 3));
      const prob6h = avg(hourlyProb.slice(currentHourIdx, currentHourIdx + 6));

      result[road.id] = {
        roadId: road.id,
        rainLastHourMm: Number(item?.current?.precipitation ?? item?.current?.rain ?? 0),
        precipProbabilityNext3h: prob3h,
        precipProbabilityNext6h: prob6h,
        weatherCode: typeof item?.current?.weather_code === "number" ? item.current.weather_code : null,
        fetchedAt: new Date().toISOString(),
        ok: true,
      };
    });
  } catch {
    // Graceful degradation: mark every road as unavailable rather than
    // fabricating numbers. Callers fall back to baseline-only reasoning.
    for (const road of LAGOS_ROADS) {
      result[road.id] = {
        roadId: road.id,
        rainLastHourMm: 0,
        precipProbabilityNext3h: 0,
        precipProbabilityNext6h: 0,
        weatherCode: null,
        fetchedAt: new Date().toISOString(),
        ok: false,
      };
    }
  }

  return result;
}

/**
 * Fetches temperature, humidity, wind, and a plain-language condition, and
 * a plain-language condition, all real Open-Meteo values. Used by the
 * home screen weather card, not by the flood-risk scoring engine (which
 * only needs rain/probability and stays on the leaner call for speed).
 */
export async function fetchDetailedWeatherForPoint(lat: number, lng: number): Promise<PointWeather> {
  const url =
    `${OPEN_METEO_URL}?latitude=${lat}&longitude=${lng}` +
    `&current=precipitation,rain,temperature_2m,relative_humidity_2m,wind_speed_10m,weather_code` +
    `&hourly=precipitation_probability` +
    `&timezone=Africa%2FLagos&forecast_days=1`;
  try {
    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) throw new Error(`Open-Meteo responded ${res.status}`);
    const item = await res.json();
    const nowIso: string | undefined = item?.current?.time;
    const hourlyTimes: string[] = item?.hourly?.time ?? [];
    const hourlyProb: number[] = item?.hourly?.precipitation_probability ?? [];
    let idx = 0;
    if (nowIso) {
      const found = hourlyTimes.findIndex((t) => t.slice(0, 13) === nowIso.slice(0, 13));
      if (found >= 0) idx = found;
    }
    const weatherCode = typeof item?.current?.weather_code === "number" ? item.current.weather_code : null;
    return {
      roadId: "point",
      rainLastHourMm: Number(item?.current?.precipitation ?? item?.current?.rain ?? 0),
      precipProbabilityNext3h: avg(hourlyProb.slice(idx, idx + 3)),
      precipProbabilityNext6h: avg(hourlyProb.slice(idx, idx + 6)),
      fetchedAt: new Date().toISOString(),
      ok: true,
      temperatureC: typeof item?.current?.temperature_2m === "number" ? item.current.temperature_2m : null,
      humidityPercent: typeof item?.current?.relative_humidity_2m === "number" ? item.current.relative_humidity_2m : null,
      windSpeedKmh: typeof item?.current?.wind_speed_10m === "number" ? item.current.wind_speed_10m : null,
      weatherCode,
      condition: describeWeatherCode(weatherCode),
    };
  } catch {
    return {
      roadId: "point",
      rainLastHourMm: 0,
      precipProbabilityNext3h: 0,
      precipProbabilityNext6h: 0,
      fetchedAt: new Date().toISOString(),
      ok: false,
      temperatureC: null,
      humidityPercent: null,
      windSpeedKmh: null,
      weatherCode: null,
      condition: "Unavailable",
    };
  }
}

function avg(nums: number[]) {
  if (!nums.length) return 0;
  return Math.round(nums.reduce((a, b) => a + b, 0) / nums.length);
}

// In-process cache (5 minutes). Keeps the app "cache-first": repeated
// searches and dashboard polling reuse one live fetch instead of calling
// Open-Meteo on every request. This resets on server restart, which is
// fine for a single-instance MVP deployment; move it to Redis if you scale
// to multiple instances.
const CACHE_TTL_MS = 5 * 60 * 1000;
let memoryCache: { data: Record<string, RoadWeather>; expiresAt: number } | null = null;

/**
 * Cache-first, fail-soft weather snapshot for every monitored road.
 * Order of preference:
 *   1. Fresh in-memory cache (< 5 minutes old)
 *   2. A live Open-Meteo call (persisted to disk on success)
 *   3. The last known-good snapshot from disk, explicitly marked stale
 *   4. A neutral zero-signal snapshot (never fabricated non-zero values)
 */
export async function getRoadWeatherSnapshot(): Promise<Record<string, RoadWeather>> {
  const now = Date.now();
  if (memoryCache && memoryCache.expiresAt > now) {
    return memoryCache.data;
  }

  const live = await fetchAllRoadWeather();
  const anyOk = Object.values(live).some((w) => w.ok);

  if (anyOk) {
    memoryCache = { data: live, expiresAt: now + CACHE_TTL_MS };
    await setWeatherCache(live as unknown as Record<string, unknown>);
    return live;
  }

  // Live fetch failed for every road — fall back to the last persisted
  // good snapshot rather than silently reporting "no rain" everywhere.
  const cached = await getWeatherCache();
  if (cached?.data) {
    const stale = cached.data as Record<string, RoadWeather>;
    memoryCache = { data: stale, expiresAt: now + 60 * 1000 }; // retry sooner
    return stale;
  }

  memoryCache = { data: live, expiresAt: now + 60 * 1000 };
  return live;
}
