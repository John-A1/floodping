"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { useGeolocation } from "@/hooks/useGeolocation";
import NearbyConditions from "@/components/NearbyConditions";
import type { RoadAssessmentDTO, FloodStatus, ReportPublicDTO } from "@/lib/types";
import { STATUS_COLOR, STATUS_EMOJI, STATUS_LABEL } from "@/lib/types";

const MapView = dynamic(() => import("@/components/MapView"), {
  ssr: false,
  loading: () => <div className="h-full w-full animate-pulse bg-surface-2" />,
});

const LEGEND_ORDER: FloodStatus[] = ["SAFE", "WATCHING", "VALIDATING", "CONFIRMED"];

export default function MapPage() {
  const [hotspots, setHotspots] = useState<RoadAssessmentDTO[]>([]);
  const [reports, setReports] = useState<ReportPublicDTO[]>([]);
  const [showRadar, setShowRadar] = useState(false);
  const [showConditions, setShowConditions] = useState(false);
  const geo = useGeolocation();

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const [hotspotsRes, reportsRes] = await Promise.all([
          fetch("/api/hotspots", { cache: "no-store" }),
          fetch("/api/reports", { cache: "no-store" }),
        ]);
        const hotspotsData = await hotspotsRes.json();
        const reportsData = await reportsRes.json();
        if (!cancelled) {
          setHotspots(hotspotsData.hotspots ?? []);
          setReports(reportsData.reports ?? []);
        }
      } catch {
        // MapView just renders with whatever it has (or nothing yet).
      }
    }
    load();
    const interval = setInterval(load, 5 * 60 * 1000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, []);

  useEffect(() => {
    geo.request();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const activeCount = hotspots.filter((h) => h.status !== "SAFE").length;

  return (
    <div className="flex h-[100dvh] flex-col">
      <div className="glass-card z-[500] mx-3 mt-3 rounded-2xl p-3.5">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="font-display text-base font-semibold text-ink">Live Flood Map</h1>
            <p className="text-xs text-ink-muted">{activeCount} active hotspot{activeCount === 1 ? "" : "s"}</p>
          </div>
          <div className="flex gap-1.5">
            <button
              type="button"
              onClick={() => setShowRadar((v) => !v)}
              className={`rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${
                showRadar ? "bg-teal text-white" : "glass-pill text-ink-muted"
              }`}
            >
              🌧 Radar
            </button>
            <button
              type="button"
              onClick={() => setShowConditions((v) => !v)}
              className={`rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${
                showConditions ? "bg-teal text-white" : "glass-pill text-ink-muted"
              }`}
            >
              📍 Nearby
            </button>
          </div>
        </div>
      </div>

      {showConditions && (
        <div className="z-[500] mx-3 mt-2.5">
          <NearbyConditions geo={geo} />
        </div>
      )}

      <div className="relative mt-3 flex-1">
        {/* Bold vertical legend, floating over the upper-left of the map
            itself — not a tiny inline row in the header. */}
        <div className="glass-card absolute left-3 top-3 z-[500] rounded-2xl p-3.5">
          <p className="mb-2 text-[10px] font-semibold uppercase tracking-wide text-ink-muted">Flood Status</p>
          <div className="flex flex-col gap-2">
            {LEGEND_ORDER.map((status) => (
              <div key={status} className="flex items-center gap-2">
                <span
                  className="h-3 w-3 shrink-0 rounded-full"
                  style={{ backgroundColor: STATUS_COLOR[status] }}
                  aria-hidden="true"
                />
                <span className="text-sm font-semibold text-ink">
                  {STATUS_EMOJI[status]} {STATUS_LABEL[status]}
                </span>
              </div>
            ))}
          </div>
        </div>

        <MapView hotspots={hotspots} reports={reports} showRadar={showRadar} className="h-full w-full" />
      </div>
    </div>
  );
}
