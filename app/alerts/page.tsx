"use client";

import { useEffect, useState } from "react";
import { useGeolocation } from "@/hooks/useGeolocation";
import { useNotificationPermission } from "@/hooks/useNotificationPermission";
import type { AlertDTO, FloodStatus } from "@/lib/types";
import { STATUS_COLOR, STATUS_EMOJI, STATUS_LABEL } from "@/lib/types";

type Tab = "all" | "nearby";

export default function AlertsPage() {
  const geo = useGeolocation();
  const notif = useNotificationPermission();
  const [tab, setTab] = useState<Tab>("all");
  const [alerts, setAlerts] = useState<AlertDTO[] | null>(null);
  const [error, setError] = useState(false);

  const hasLocation = geo.status === "granted" && geo.lat !== null && geo.lon !== null;

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const params = new URLSearchParams();
        if (tab === "nearby" && hasLocation) {
          params.set("lat", String(geo.lat));
          params.set("lon", String(geo.lon));
          params.set("sort", "distance");
        }
        const res = await fetch(`/api/alerts?${params.toString()}`, { cache: "no-store" });
        if (!res.ok) throw new Error("failed");
        const data = await res.json();
        if (!cancelled) {
          setAlerts(data.alerts);
          setError(false);
        }
      } catch {
        if (!cancelled) setError(true);
      }
    }
    load();
    const interval = setInterval(load, 3 * 60 * 1000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [tab, hasLocation, geo.lat, geo.lon]);

  function selectNearby() {
    setTab("nearby");
    if (geo.status === "idle" || geo.status === "denied") geo.request();
  }

  return (
    <main className="mx-auto max-w-lg px-4 pb-8 pt-6">
      <div className="flex items-start justify-between gap-3">
        <h1 className="font-display text-xl font-bold text-ink">🚨 Active Alerts</h1>
        {notif.permission === "default" && (
          <button
            type="button"
            onClick={notif.request}
            className="glass-pill shrink-0 rounded-full px-3 py-1.5 text-xs font-medium text-ink-muted"
          >
            🔔 Enable
          </button>
        )}
        {notif.permission === "granted" && (
          <span className="glass-pill shrink-0 rounded-full px-3 py-1.5 text-xs text-teal">🔔 On</span>
        )}
      </div>

      <div className="mt-3 flex gap-2">
        <button
          type="button"
          onClick={() => setTab("all")}
          className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors ${
            tab === "all" ? "bg-teal text-white" : "glass-pill text-ink-muted"
          }`}
        >
          All Lagos
        </button>
        <button
          type="button"
          onClick={selectNearby}
          className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors ${
            tab === "nearby" ? "bg-teal text-white" : "glass-pill text-ink-muted"
          }`}
        >
          Nearby
        </button>
      </div>

      {tab === "nearby" && !hasLocation && (
        <p className="mt-2 text-xs text-ink-muted">
          {geo.status === "requesting" ? "Requesting your location…" : "Share your location to sort alerts by distance."}
        </p>
      )}

      <div className="mt-4 space-y-2">
        {error && !alerts && (
          <p className="text-sm text-ink-muted">
            Flood intelligence temporarily unavailable. Using last verified information where possible.
          </p>
        )}

        {!alerts && !error && Array.from({ length: 3 }).map((_, i) => <div key={i} className="glass-card h-16 animate-pulse rounded-2xl" />)}

        {alerts?.length === 0 && (
          <div className="glass-card rounded-2xl p-6 text-center">
            <p className="text-sm text-ink-muted">
              {tab === "nearby" ? "No active flood alerts near you right now." : "No active flood alerts right now."} Ask about a
              specific road on the home screen for details.
            </p>
          </div>
        )}

        {alerts?.map((a) => {
          const color = STATUS_COLOR[a.status as FloodStatus];
          return (
            <div key={a.id} className="glass-card flex items-start gap-3 rounded-2xl p-3.5">
              <span className="mt-0.5 text-lg" aria-hidden="true">
                {STATUS_EMOJI[a.status as FloodStatus]}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <p className="truncate font-display text-sm font-semibold text-ink">{a.road}</p>
                  <span className="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold" style={{ backgroundColor: `${color}1A`, color }}>
                    {STATUS_LABEL[a.status as FloodStatus]}
                  </span>
                </div>
                <p className="text-xs text-ink-muted">
                  {a.area}
                  {a.distanceKm !== null ? ` · ${a.distanceKm.toFixed(1)} km away` : ""}
                </p>
                <p className="mt-1 text-xs text-ink">{a.message}</p>
              </div>
            </div>
          );
        })}
      </div>
    </main>
  );
}
