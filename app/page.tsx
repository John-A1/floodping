"use client";

import { useEffect, useState } from "react";
import { useDeviceId } from "@/hooks/useDeviceId";
import { useGeolocation } from "@/hooks/useGeolocation";
import SearchBar from "@/components/SearchBar";
import ChatResponseCard from "@/components/ChatResponseCard";
import LocationWeatherCard from "@/components/LocationWeatherCard";
import MiniMap from "@/components/MiniMap";
import NearbyHotspotsList from "@/components/NearbyHotspotsList";
import AlertsCarousel from "@/components/AlertsCarousel";
import HotspotList from "@/components/HotspotList";
import BroadcastBanner from "@/components/BroadcastBanner";
import type { ChatResponseDTO, RoadAssessmentDTO } from "@/lib/types";

export default function HomePage() {
  const deviceId = useDeviceId();
  const geo = useGeolocation();
  const [result, setResult] = useState<ChatResponseDTO | null>(null);
  const [hotspots, setHotspots] = useState<RoadAssessmentDTO[]>([]);

  // No custom onboarding screen — just the browser's own native location
  // prompt, every time the app loads. If it was already granted/denied,
  // the browser resolves this silently with no popup; if not yet decided,
  // the native permission dialog appears immediately.
  useEffect(() => {
    geo.request();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const res = await fetch("/api/hotspots", { cache: "no-store" });
        const data = await res.json();
        if (!cancelled) setHotspots(data.hotspots ?? []);
      } catch {
        // Sections below handle their own empty/loading states.
      }
    }
    load();
    const interval = setInterval(load, 5 * 60 * 1000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, []);

  const liveLat = geo.status === "granted" ? geo.lat : null;
  const liveLon = geo.status === "granted" ? geo.lon : null;

  return (
    <main className="mx-auto flex max-w-lg flex-col gap-5 px-4 pb-8 pt-6">
      <header className="flex items-center gap-2 px-1">
        <img src="/brand/icon-192.png" alt="" className="h-8 w-8 rounded-xl" />
        <span className="font-display text-lg font-semibold tracking-tight text-ink">floodping</span>
      </header>

      <BroadcastBanner />

      <div className="animate-in delay-1">
        <LocationWeatherCard geo={geo} />
      </div>

      <div className="animate-in delay-2">
        <SearchBar deviceId={deviceId} lat={liveLat} lon={liveLon} onResult={setResult} />
      </div>

      {result && <ChatResponseCard result={result} deviceId={deviceId} />}

      <div className="animate-in delay-3">
        <MiniMap hotspots={hotspots} />
      </div>

      <div className="animate-in delay-4">
        <NearbyHotspotsList hotspots={hotspots} userLat={liveLat} userLon={liveLon} />
      </div>

      <section>
        <SectionHeading title="Active Alerts" />
        <AlertsCarousel hotspots={hotspots} />
      </section>

      <section>
        <SectionHeading title="Current Hotspots" />
        <HotspotList />
      </section>

      <p className="bg-gradient-to-r from-teal to-[#1D4ED8] bg-clip-text px-1 text-center font-display text-xs font-semibold uppercase tracking-wide text-transparent">
        Your intelligent flood alert agent
      </p>
    </main>
  );
}

function SectionHeading({ title }: { title: string }) {
  return <h2 className="mb-2 px-1 font-display text-sm font-semibold uppercase tracking-wide text-ink-muted">{title}</h2>;
}
