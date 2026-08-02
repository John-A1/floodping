"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import type { RoadAssessmentDTO } from "@/lib/types";

const MapView = dynamic(() => import("@/components/MapView"), {
  ssr: false,
  loading: () => <div className="h-full w-full animate-pulse bg-surface-2" />,
});

export default function MiniMap({ hotspots }: { hotspots: RoadAssessmentDTO[] }) {
  const activeCount = hotspots.filter((h) => h.status !== "SAFE").length;

  return (
    <Link href="/map" className="glass-card block overflow-hidden rounded-3xl">
      <div className="flex items-center justify-between px-4 pt-3.5">
        <p className="font-display text-sm font-semibold uppercase tracking-wide text-ink-muted">Live Flood Map</p>
      </div>
      <div className="relative mt-2 h-[220px] w-full">
        <MapView hotspots={hotspots} interactive={false} className="h-full w-full" />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-white/40 via-transparent to-transparent" />
      </div>
      <div className="flex items-center justify-between px-4 py-3">
        <span className="text-xs text-ink-muted">{activeCount} active hotspot{activeCount === 1 ? "" : "s"}</span>
        <span className="rounded-full bg-gradient-to-r from-teal to-[#38BDF8] px-3 py-1.5 text-xs font-semibold text-white shadow-sm shadow-teal/25">Open Full Map</span>
      </div>
    </Link>
  );
}
