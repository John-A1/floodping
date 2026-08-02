"use client";

import type { RoadAssessmentDTO, FloodStatus } from "@/lib/types";
import { STATUS_COLOR, STATUS_LABEL } from "@/lib/types";

export default function AlertsCarousel({ hotspots }: { hotspots: RoadAssessmentDTO[] }) {
  if (hotspots.length === 0) {
    return (
      <div className="flex gap-2">
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className="glass-card h-20 w-32 shrink-0 animate-pulse rounded-2xl" />
        ))}
      </div>
    );
  }

  const top = [...hotspots].sort((a, b) => b.riskScore - a.riskScore).slice(0, 10);

  return (
    <div className="no-scrollbar -mx-4 flex gap-2.5 overflow-x-auto px-4 pb-1">
      {top.map((h) => {
        const color = STATUS_COLOR[h.status as FloodStatus];
        return (
          <div
            key={h.road.id}
            className="glass-card flex w-32 shrink-0 flex-col justify-between rounded-2xl p-3"
            style={{ borderTop: `3px solid ${color}` }}
          >
            <p className="truncate text-sm font-medium text-ink">{h.road.name}</p>
            <span className="mt-2 self-start rounded-full px-2 py-0.5 text-[11px] font-semibold" style={{ backgroundColor: `${color}1A`, color }}>
              {STATUS_LABEL[h.status as FloodStatus]}
            </span>
          </div>
        );
      })}
    </div>
  );
}
