"use client";

import { useCallback, useEffect, useState } from "react";
import type { useGeolocation } from "@/hooks/useGeolocation";
import { STATUS_COLOR, STATUS_LABEL, classifyStormLevel, type FloodStatus, type StormLevel } from "@/lib/types";

type WeatherData = {
  area: string | null;
  weather: {
    ok: boolean;
    temperatureC: number | null;
    humidityPercent: number | null;
    windSpeedKmh: number | null;
    weatherCode: number | null;
    condition: string;
    rainLastHourMm: number;
    precipProbabilityNext3h: number;
  };
  nearestHotspot: {
    road: { name: string; area: string };
    status: FloodStatus;
    distanceKm: number;
  };
};

function greeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return "Good Morning";
  if (hour < 17) return "Good Afternoon";
  return "Good Evening";
}

function conditionEmoji(condition: string): string {
  const c = condition.toLowerCase();
  if (c.includes("thunder")) return "⛈️";
  if (c.includes("shower") || c.includes("rain")) return "🌧️";
  if (c.includes("drizzle")) return "🌦️";
  if (c.includes("fog")) return "🌫️";
  if (c.includes("overcast") || c.includes("cloud")) return "☁️";
  if (c.includes("clear")) return "☀️";
  return "🌤️";
}

const STORM_LEVELS: { level: StormLevel; label: string }[] = [
  { level: "clear", label: "Clear Sky" },
  { level: "light_rain", label: "Light Rain" },
  { level: "heavy_storm", label: "Heavy Storm" },
];

export default function LocationWeatherCard({ geo }: { geo: ReturnType<typeof useGeolocation> }) {
  const [data, setData] = useState<WeatherData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);

  const hasLocation = geo.status === "granted" && geo.lat !== null && geo.lon !== null;

  const load = useCallback(() => {
    if (!hasLocation) return;
    setLoading(true);
    setError(false);
    fetch(`/api/weather?lat=${geo.lat}&lon=${geo.lon}`, { cache: "no-store" })
      .then((res) => res.json())
      .then((json) => setData(json))
      .catch(() => setError(true))
      .finally(() => setLoading(false));
  }, [hasLocation, geo.lat, geo.lon]);

  useEffect(() => {
    // Standard fetch-on-effect pattern, driven by a real geolocation
    // dependency change — not derivable from render-time state alone.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
    // Poll for fresh conditions — without this, the card would silently
    // go stale (e.g. still showing "Clear Sky" well after rain starts)
    // for as long as the tab stays open. 3 minutes balances freshness
    // against Open-Meteo call volume.
    const interval = setInterval(load, 3 * 60 * 1000);
    return () => clearInterval(interval);
  }, [load]);

  if (geo.status === "idle" || geo.status === "requesting") {
    return (
      <div className="glass-card rounded-3xl p-5">
        <p className="font-display text-lg font-semibold text-ink">{greeting()} 👋</p>
        <p className="mt-1 text-sm text-ink-muted">Requesting your location…</p>
        <div className="mt-3 h-24 animate-pulse rounded-2xl bg-surface-2" />
      </div>
    );
  }

  if (!hasLocation) {
    return (
      <div className="glass-card rounded-3xl p-5">
        <div className="flex items-center justify-between">
          <p className="font-display text-lg font-semibold text-ink">{greeting()} 👋</p>
          <button type="button" onClick={geo.request} className="rounded-full bg-gradient-to-r from-teal to-[#38BDF8] px-3 py-1.5 text-xs font-semibold text-white shadow-sm shadow-teal/25">
            Enable location
          </button>
        </div>
        <p className="mt-1 text-sm text-ink-muted">
          Location isn&apos;t shared — showing Lagos-wide intelligence only. Ask about any road below.
        </p>
      </div>
    );
  }

  if (error || (!loading && !data)) {
    return (
      <div className="glass-card rounded-3xl p-5">
        <p className="font-display text-lg font-semibold text-ink">{greeting()} 👋</p>
        <p className="mt-1 text-sm text-ink-muted">Weather temporarily unavailable — using last verified information.</p>
      </div>
    );
  }

  if (!data) {
    return <div className="glass-card h-64 animate-pulse rounded-3xl" />;
  }

  const statusColor = STATUS_COLOR[data.nearestHotspot.status];
  const isSafe = data.nearestHotspot.status === "SAFE";
  const stormLevel = classifyStormLevel(data.weather.rainLastHourMm, data.weather.weatherCode);

  return (
    <div className="glass-card-glow animate-in overflow-hidden rounded-3xl">
      <div className="p-5 pb-4">
        <div className="flex items-start justify-between">
          <div>
            <p className="font-display text-lg font-semibold text-ink">{greeting()} 👋</p>
            <p className="mt-0.5 flex items-center gap-1 text-sm text-ink-muted">📍 {data.area ?? "Lagos"}</p>
          </div>
          <button
            type="button"
            onClick={load}
            disabled={loading}
            className="glass-pill rounded-full px-3 py-1.5 text-xs font-medium text-ink-muted transition-transform active:scale-95 disabled:opacity-50"
          >
            <span className={loading ? "inline-block animate-spin" : "inline-block"}>🔄</span> Refresh
          </button>
        </div>

        <div className="mt-2 flex items-center gap-1.5 text-sm" style={{ color: isSafe ? undefined : statusColor }}>
          <span className="h-2 w-2 rounded-full" style={{ backgroundColor: statusColor }} />
          <span className="font-medium">
            {isSafe ? "No flooding reported near you." : `${STATUS_LABEL[data.nearestHotspot.status]}: ${data.nearestHotspot.road.name}, ${data.nearestHotspot.distanceKm.toFixed(1)}km away.`}
          </span>
        </div>
      </div>

      {data.weather.ok && (
        <>
          <div className="mx-5 rounded-2xl bg-gradient-to-br from-teal/10 to-[#1D4ED8]/5 p-4">
            <div className="flex items-center justify-between">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted">Lagos State Weather</p>
            </div>
            <div className="mt-2 flex items-center gap-3">
              <span className="text-4xl">{conditionEmoji(data.weather.condition)}</span>
              <div>
                <p className="bg-gradient-to-br from-teal to-[#1D4ED8] bg-clip-text font-display text-3xl font-bold text-transparent">
                  {data.weather.temperatureC !== null ? `${Math.round(data.weather.temperatureC)}°C` : "—"}
                </p>
                <p className="text-sm font-medium text-ink-muted">{data.weather.condition}</p>
              </div>
            </div>

            {data.weather.rainLastHourMm > 0 && (
              <div className="mt-3 rounded-xl bg-confirmed/10 px-3 py-2">
                <p className="text-xs font-semibold text-confirmed">Rainfall: {data.weather.rainLastHourMm.toFixed(1)} mm/hr</p>
              </div>
            )}

            <div className="mt-3 flex gap-2">
              <StatPill icon="💧" label="Hum" value={data.weather.humidityPercent !== null ? `${data.weather.humidityPercent}%` : "—"} />
              <StatPill icon="🌧" label="Prob" value={`${data.weather.precipProbabilityNext3h}%`} />
              <StatPill icon="💨" label="" value={data.weather.windSpeedKmh !== null ? `${Math.round(data.weather.windSpeedKmh)} km/h` : "—"} />
            </div>
          </div>

          <div className="m-5 mt-4 rounded-2xl border border-border p-3">
            <p className="mb-2 text-center text-[10px] font-semibold uppercase tracking-wide text-ink-muted">
              Storm Prediction
            </p>
            <div className="grid grid-cols-3 gap-1.5">
              {STORM_LEVELS.map((s) => (
                <div
                  key={s.level}
                  className={`rounded-xl py-2 text-center text-[11px] font-semibold transition-colors ${
                    stormLevel === s.level
                      ? "bg-gradient-to-r from-teal to-[#38BDF8] text-white shadow-sm shadow-teal/25"
                      : "text-ink-muted"
                  }`}
                >
                  {s.label}
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function StatPill({ icon, label, value }: { icon: string; label: string; value: string }) {
  return (
    <div className="flex flex-1 items-center justify-center gap-1 rounded-xl bg-white/60 py-2">
      <span className="text-xs">{icon}</span>
      <span className="text-xs font-medium text-ink">
        {value}
        {label ? ` ${label}` : ""}
      </span>
    </div>
  );
}
