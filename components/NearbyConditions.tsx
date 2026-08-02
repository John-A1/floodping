"use client";

import { useEffect, useState } from "react";
import type { useGeolocation } from "@/hooks/useGeolocation";
import { STATUS_COLOR, STATUS_LABEL, type FloodStatus } from "@/lib/types";

type NearbyData = {
  area: string | null;
  nearestHotspot: {
    road: { name: string; area: string };
    status: FloodStatus;
    confidence: string;
    distanceKm: number;
  };
};

export default function NearbyConditions({ geo }: { geo: ReturnType<typeof useGeolocation> }) {
  const [data, setData] = useState<NearbyData | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (geo.status !== "granted" || geo.lat === null || geo.lon === null) return;
    let cancelled = false;
    // Standard fetch-on-effect loading flag, driven by a real geolocation
    // permission change — not derivable from render-time state alone.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLoading(true);
    fetch(`/api/weather?lat=${geo.lat}&lon=${geo.lon}`, { cache: "no-store" })
      .then((res) => res.json())
      .then((json) => {
        if (!cancelled) setData(json);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [geo.status, geo.lat, geo.lon]);

  if (geo.status === "idle" || geo.status === "requesting") {
    return (
      <div className="glass-card rounded-2xl p-4">
        <p className="text-sm text-ink">See flood conditions near you.</p>
        <div className="mt-3 flex gap-2">
          <button
            type="button"
            onClick={geo.request}
            disabled={geo.status === "requesting"}
            className="rounded-xl bg-teal px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
          >
            {geo.status === "requesting" ? "Requesting…" : "Allow location"}
          </button>
          <button
            type="button"
            onClick={geo.continueWithoutLocation}
            className="rounded-xl border border-border px-3 py-1.5 text-xs text-ink-muted hover:text-ink"
          >
            Continue without location
          </button>
        </div>
      </div>
    );
  }

  if (geo.status === "denied" || geo.status === "unsupported") {
    return (
      <div className="glass-card rounded-2xl p-4">
        <p className="text-sm text-ink-muted">
          Location isn&apos;t shared — showing Lagos-wide intelligence only. You can still ask about any road above.
        </p>
      </div>
    );
  }

  if (loading || !data) {
    return <div className="glass-card h-20 animate-pulse rounded-2xl" />;
  }

  const color = STATUS_COLOR[data.nearestHotspot.status];
  const isSafe = data.nearestHotspot.status === "SAFE";

  return (
    <div className="glass-card rounded-2xl p-4">
      <p className="font-display text-sm font-semibold text-ink">Conditions near you</p>
      <p className="mt-1 text-sm" style={{ color: isSafe ? undefined : color }}>
        {isSafe ? "No confirmed flooding nearby." : `${STATUS_LABEL[data.nearestHotspot.status]} nearby.`}
      </p>
      <div className="mt-3 flex items-center justify-between rounded-xl bg-surface-2 px-3 py-2">
        <div>
          <p className="text-xs text-ink-muted">Nearest monitored hotspot</p>
          <p className="text-sm font-medium text-ink">{data.nearestHotspot.road.name}</p>
          <p className="text-xs text-ink-muted">{data.nearestHotspot.distanceKm.toFixed(1)} km away</p>
        </div>
        <span className="shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold" style={{ backgroundColor: `${color}1A`, color }}>
          {STATUS_LABEL[data.nearestHotspot.status]}
        </span>
      </div>
    </div>
  );
}
