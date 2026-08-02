// Shared frontend types — mirror the JSON shapes returned by app/api/*.
// Kept intentionally plain (no route/accessibility fields — Amendment A001).

export type FloodStatus = "SAFE" | "WATCHING" | "VALIDATING" | "CONFIRMED";
export type ConfidenceBand = "LOW" | "MEDIUM" | "HIGH" | "CONFIRMED";

export type RoadAssessmentDTO = {
  road: {
    id: string;
    name: string;
    area: string;
    lat: number;
    lng: number;
    baselineRisk: number;
    note: string;
  };
  status: FloodStatus;
  confidence: ConfidenceBand;
  riskScore: number;
  stormLevel: StormLevel | null;
  evidence: string[];
  recommendation: string;
  distanceKm?: number;
};

export type ChatResponseDTO = {
  responseId: string;
  query?: string;
  answer: string;
  destination: string;
  destinationState: FloodStatus | null;
  confidenceBand: ConfidenceBand | null;
  stormLevel: StormLevel | null;
  evidenceSummary: string[];
  recommendation: string | null;
  matchedHotspot: string | null;
  routeRequestRedirected?: boolean;
  deepLink?: string;
};

export type AlertDTO = {
  id: string;
  road: string;
  area: string;
  status: FloodStatus;
  confidence: ConfidenceBand;
  stormLevel: StormLevel | null;
  message: string;
  riskScore: number;
  distanceKm: number | null;
};

export type PointWeatherDTO = {
  ok: boolean;
  temperatureC: number | null;
  humidityPercent: number | null;
  windSpeedKmh: number | null;
  weatherCode: number | null;
  condition: string;
  rainLastHourMm: number;
  precipProbabilityNext3h: number;
};

export type ReportPublicDTO = {
  id: string;
  roadId: string | null;
  lat: number;
  lng: number;
  accuracyM: number | null;
  reportType: "ROAD_DRY" | "MINOR_FLOOD" | "MODERATE_FLOOD" | "SEVERE_FLOOD";
  notes: string | null;
  mediaPath: string | null;
  mediaType: "photo" | "video" | null;
  mediaVerification: { looksLikeFlood: boolean; aiConfidence: string; note: string } | null;
  createdAt: string;
};

// Risk palette — bright, consumer-app-friendly (Safe/Watching/Validating/
// Confirmed), used consistently across map markers, cards, and badges.
export const STATUS_COLOR: Record<FloodStatus, string> = {
  SAFE: "#22C55E",
  WATCHING: "#F59E0B",
  VALIDATING: "#FB923C",
  CONFIRMED: "#EF4444",
};

export const STATUS_LABEL: Record<FloodStatus, string> = {
  SAFE: "Safe",
  WATCHING: "Watching",
  VALIDATING: "Validating",
  CONFIRMED: "Confirmed flooding",
};

export const STATUS_EMOJI: Record<FloodStatus, string> = {
  SAFE: "🟢",
  WATCHING: "🟡",
  VALIDATING: "🟠",
  CONFIRMED: "🔴",
};

export const REPORT_TYPE_ICON: Record<ReportPublicDTO["reportType"], string> = {
  ROAD_DRY: "☀️",
  MINOR_FLOOD: "💧",
  MODERATE_FLOOD: "🌊",
  SEVERE_FLOOD: "🚫",
};

export const REPORT_TYPE_LABEL: Record<ReportPublicDTO["reportType"], string> = {
  ROAD_DRY: "Dry",
  MINOR_FLOOD: "Minor flooding",
  MODERATE_FLOOD: "Moderate flooding",
  SEVERE_FLOOD: "Severe flooding",
};

export type StormLevel = "clear" | "light_rain" | "heavy_storm";

export const STORM_LABEL: Record<StormLevel, string> = {
  clear: "Clear Sky",
  light_rain: "Light Rain",
  heavy_storm: "Heavy Storm",
};

export const STORM_EMOJI: Record<StormLevel, string> = {
  clear: "☀️",
  light_rain: "🌦️",
  heavy_storm: "⛈️",
};

/** Simple 3-tier classification backed by real Open-Meteo data (rain rate
 * + WMO weather code) — thunderstorm codes or heavy rain rates count as
 * "heavy_storm", any other detected precipitation as "light_rain",
 * otherwise "clear". */
export function classifyStormLevel(rainMm: number, weatherCode: number | null): StormLevel {
  if (weatherCode !== null && weatherCode >= 95) return "heavy_storm";
  if (rainMm >= 4) return "heavy_storm";
  if (rainMm > 0 || (weatherCode !== null && weatherCode >= 51 && weatherCode <= 82)) return "light_rain";
  return "clear";
}

/** "5 minutes ago" style relative time, used throughout the redesigned UI. */
export function timeAgo(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min${mins === 1 ? "" : "s"} ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? "" : "s"} ago`;
  const days = Math.floor(hours / 24);
  return `${days} day${days === 1 ? "" : "s"} ago`;
}
