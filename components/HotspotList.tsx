"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import type { RoadAssessmentDTO, FloodStatus } from "@/lib/types";
import { STATUS_COLOR, STATUS_EMOJI, STATUS_LABEL } from "@/lib/types";

const POLL_MS = 5 * 60 * 1000;
const COLLAPSED_LIMIT = 3;

/**
 * "Intelligent" in the sense that it adapts to what's actually happening
 * instead of always rendering a fixed-length list:
 *   - Active (non-SAFE) roads are shown first, since they're the reason
 *     anyone would look at this section at all.
 *   - If nothing is active, one reassuring summary line replaces what
 *     would otherwise be a repetitive scroll of green rows.
 *   - Only ever shows a handful at once, with an explicit "show more" the
 *     user opts into — never a long default list.
 */
export default function HotspotList() {
  const [hotspots, setHotspots] = useState<RoadAssessmentDTO[] | null>(null);
  const [error, setError] = useState(false);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const res = await fetch("/api/hotspots", { cache: "no-store" });
        if (!res.ok) throw new Error("failed");
        const data = await res.json();
        if (!cancelled) {
          setHotspots(data.hotspots);
          setError(false);
        }
      } catch {
        if (!cancelled) setError(true);
      }
    }

    load();
    const interval = setInterval(load, POLL_MS);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, []);

  if (error && !hotspots) {
    return (
      <p className="text-sm text-ink-muted">
        Flood intelligence temporarily unavailable. Using last verified information where possible.
      </p>
    );
  }

  if (!hotspots) {
    return (
      <div className="space-y-2">
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className="glass-card h-16 animate-pulse rounded-2xl" />
        ))}
      </div>
    );
  }

  const active = hotspots.filter((h) => h.status !== "SAFE").sort((a, b) => b.riskScore - a.riskScore);
  const safeCount = hotspots.length - active.length;

  // Nothing active anywhere — one line beats a wall of green rows.
  if (active.length === 0) {
    return (
      <div className="glass-card flex items-center gap-3 rounded-2xl p-4">
        <span className="text-xl" aria-hidden="true">
          🟢
        </span>
        <p className="text-sm text-ink">All {hotspots.length} monitored roads are currently safe.</p>
      </div>
    );
  }

  const visible = expanded ? active : active.slice(0, COLLAPSED_LIMIT);
  const remaining = active.length - visible.length;

  return (
    <div className="space-y-2">
      <ul className="space-y-2">
        {visible.map((h) => {
          const color = STATUS_COLOR[h.status as FloodStatus];
          return (
            <li key={h.road.id} className="glass-card flex items-center gap-3 rounded-2xl p-3.5">
              <span className="text-lg" aria-hidden="true">
                {STATUS_EMOJI[h.status as FloodStatus]}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-ink">{h.road.name}</p>
                <p className="truncate text-xs text-ink-muted">{h.road.area}</p>
              </div>
              <span
                className="shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold"
                style={{ backgroundColor: `${color}1A`, color }}
              >
                {STATUS_LABEL[h.status as FloodStatus]}
              </span>
            </li>
          );
        })}
      </ul>

      <div className="flex items-center justify-between px-1">
        {remaining > 0 ? (
          <button type="button" onClick={() => setExpanded(true)} className="text-xs font-medium text-teal">
            Show {remaining} more
          </button>
        ) : (
          <span className="text-xs text-ink-muted">
            {safeCount} other monitored road{safeCount === 1 ? "" : "s"} currently safe
          </span>
        )}
        <Link href="/alerts" className="text-xs font-medium text-teal">
          View all alerts
        </Link>
      </div>
    </div>
  );
}
