"use client";

import type { RoadAssessmentDTO, FloodStatus } from "@/lib/types";
import { STATUS_EMOJI, STATUS_LABEL } from "@/lib/types";
import { haversineKm } from "@/lib/roads";

export default function NearbyHotspotsList({
  hotspots,
  userLat,
  userLon,
  limit = 3,
}: {
  hotspots: RoadAssessmentDTO[];
  userLat: number | null;
  userLon: number | null;
  limit?: number;
}) {
  if (hotspots.length === 0) {
    return (
      <div className="glass-card rounded-2xl p-4">
        <div className="h-16 animate-pulse rounded-xl bg-surface-2" />
      </div>
    );
  }

  const ranked =
    userLat !== null && userLon !== null
      ? [...hotspots].sort(
          (a, b) =>
            haversineKm(userLat, userLon, a.road.lat, a.road.lng) - haversineKm(userLat, userLon, b.road.lat, b.road.lng)
        )
      : [...hotspots].sort((a, b) => b.riskScore - a.riskScore);

  const visible = ranked.slice(0, limit);

  return (
    <div className="glass-card rounded-2xl p-4">
      <ul className="space-y-2.5">
        {visible.map((h) => (
          <li key={h.road.id} className="flex items-center justify-between">
            <span className="flex items-center gap-2 text-sm text-ink">
              <span aria-hidden="true">{STATUS_EMOJI[h.status as FloodStatus]}</span>
              {h.road.name}
            </span>
            <span className="text-xs font-medium text-ink-muted">{STATUS_LABEL[h.status as FloodStatus]}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
