"use client";

import "leaflet/dist/leaflet.css";
import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import type { RoadAssessmentDTO, FloodStatus, ReportPublicDTO } from "@/lib/types";
import { STATUS_COLOR, STATUS_LABEL, REPORT_TYPE_ICON, REPORT_TYPE_LABEL, timeAgo } from "@/lib/types";

const LAGOS_CENTER: [number, number] = [6.5244, 3.3792];

// RainViewer's public tile API — free, no key required, real radar-derived
// precipitation imagery (not fabricated from our sparse hotspot points).
// If it's unreachable, the radar toggle simply does nothing; the rest of
// the map is unaffected.
const RAINVIEWER_INDEX_URL = "https://api.rainviewer.com/public/weather-maps.json";

export default function MapView({
  hotspots,
  reports = [],
  showRadar = false,
  interactive = true,
  className,
}: {
  hotspots: RoadAssessmentDTO[];
  reports?: ReportPublicDTO[];
  showRadar?: boolean;
  interactive?: boolean;
  className?: string;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const hotspotLayerRef = useRef<L.LayerGroup | null>(null);
  const reportLayerRef = useRef<L.LayerGroup | null>(null);
  const radarLayerRef = useRef<L.TileLayer | null>(null);
  const [radarUnavailable, setRadarUnavailable] = useState(false);

  // Initialize the map once.
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: LAGOS_CENTER,
      zoom: 11,
      zoomControl: interactive,
      attributionControl: true,
      dragging: interactive,
      scrollWheelZoom: interactive,
      doubleClickZoom: interactive,
      touchZoom: interactive,
      boxZoom: interactive,
      keyboard: interactive,
    });

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: "&copy; OpenStreetMap contributors",
    }).addTo(map);

    hotspotLayerRef.current = L.layerGroup().addTo(map);
    reportLayerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Redraw hotspot markers whenever data changes.
  useEffect(() => {
    const map = mapRef.current;
    const layer = hotspotLayerRef.current;
    if (!map || !layer) return;

    layer.clearLayers();

    for (const h of hotspots) {
      const color = STATUS_COLOR[h.status as FloodStatus];
      const radius = 9 + h.riskScore * 9;

      const marker = L.circleMarker([h.road.lat, h.road.lng], {
        radius,
        color: "#ffffff",
        weight: 2,
        fillColor: color,
        fillOpacity: 0.85,
      });

      const evidenceHtml = h.evidence
        .slice(0, 3)
        .map((line) => `<li>${escapeHtml(line)}</li>`)
        .join("");

      marker.bindPopup(
        `<div style="font-family:Inter,sans-serif;min-width:210px">
          <strong style="font-family:'Space Grotesk',sans-serif;font-size:14px;color:#0F172A">${escapeHtml(h.road.name)}</strong>
          <div style="color:#64748B;font-size:12px;margin-bottom:6px">${escapeHtml(h.road.area)}</div>
          <span style="display:inline-block;padding:3px 9px;border-radius:999px;font-size:11px;font-weight:600;background:${color}1A;color:${color}">
            ${STATUS_LABEL[h.status as FloodStatus]}
          </span>
          <div style="font-size:12px;color:#64748B;margin-top:5px">Confidence: ${escapeHtml(h.confidence)}</div>
          <ul style="margin:8px 0 0 16px;padding:0;font-size:12px;color:#334155;line-height:1.5">${evidenceHtml}</ul>
        </div>`
      );

      marker.addTo(layer);
    }
  }, [hotspots]);

  // Redraw recent-report markers whenever data changes.
  useEffect(() => {
    const map = mapRef.current;
    const layer = reportLayerRef.current;
    if (!map || !layer) return;

    layer.clearLayers();

    for (const r of reports) {
      const icon = L.divIcon({
        className: "",
        html: `<div style="width:26px;height:26px;border-radius:9999px;background:#ffffff;border:2px solid #2563EB;display:flex;align-items:center;justify-content:center;font-size:13px;box-shadow:0 2px 6px rgba(15,23,42,0.15)">${REPORT_TYPE_ICON[r.reportType]}</div>`,
        iconSize: [26, 26],
        iconAnchor: [13, 13],
      });

      const marker = L.marker([r.lat, r.lng], { icon });

      // Draw the accuracy radius so viewers see this is an approximate
      // area, not a surveyed pinpoint — GPS fixes are commonly 20-150m
      // off, and hiding that made a correct pin look "wrong" before.
      if (r.accuracyM && r.accuracyM > 0) {
        L.circle([r.lat, r.lng], {
          radius: r.accuracyM,
          color: "#2563EB",
          weight: 1,
          fillColor: "#2563EB",
          fillOpacity: 0.06,
          dashArray: "4 4",
        }).addTo(layer);
      }

      const accuracyHtml =
        r.accuracyM !== null
          ? r.accuracyM > 75
            ? `<div style="font-size:11px;color:#F59E0B;margin-top:4px">⚠ Approximate location (±${Math.round(r.accuracyM)}m GPS accuracy)</div>`
            : `<div style="font-size:11px;color:#64748B;margin-top:4px">±${Math.round(r.accuracyM)}m accuracy</div>`
          : "";
      const verificationHtml = r.mediaVerification
        ? `<div style="font-size:11px;color:#64748B;margin-top:4px">Photo check: ${r.mediaVerification.looksLikeFlood ? "consistent with flooding" : "inconclusive"} (${escapeHtml(r.mediaVerification.aiConfidence)} confidence)</div>`
        : "";
      const mediaHtml = r.mediaPath
        ? r.mediaType === "photo"
          ? `<img src="${escapeHtml(r.mediaPath)}" style="margin-top:8px;width:100%;border-radius:10px;max-height:140px;object-fit:cover" />`
          : `<div style="margin-top:8px;font-size:11px;color:#64748B">🎥 Video attached</div>`
        : "";

      marker.bindPopup(
        `<div style="font-family:Inter,sans-serif;min-width:190px">
          <strong style="font-size:13px;color:#0F172A">${REPORT_TYPE_ICON[r.reportType]} ${escapeHtml(REPORT_TYPE_LABEL[r.reportType])}</strong>
          <div style="font-size:11px;color:#64748B;margin-top:2px">${escapeHtml(timeAgo(r.createdAt))}</div>
          ${r.notes ? `<div style="font-size:12px;color:#334155;margin-top:6px">${escapeHtml(r.notes)}</div>` : ""}
          ${accuracyHtml}
          ${verificationHtml}
          ${mediaHtml}
        </div>`
      );

      marker.addTo(layer);
    }
  }, [reports]);

  // Rainfall radar overlay — real RainViewer tiles, added/removed on toggle.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (!showRadar) {
      if (radarLayerRef.current) {
        map.removeLayer(radarLayerRef.current);
        radarLayerRef.current = null;
      }
      return;
    }

    let cancelled = false;
    fetch(RAINVIEWER_INDEX_URL)
      .then((res) => res.json())
      .then((data) => {
        if (cancelled) return;
        const frames = data?.radar?.past;
        const latest = Array.isArray(frames) ? frames[frames.length - 1] : null;
        if (!latest?.path) {
          setRadarUnavailable(true);
          return;
        }
        const tileUrl = `https://tilecache.rainviewer.com${latest.path}/256/{z}/{x}/{y}/4/1_1.png`;
        const layer = L.tileLayer(tileUrl, { opacity: 0.55, maxZoom: 19 });
        layer.addTo(map);
        radarLayerRef.current = layer;
        setRadarUnavailable(false);
      })
      .catch(() => {
        if (!cancelled) setRadarUnavailable(true);
      });

    return () => {
      cancelled = true;
    };
  }, [showRadar]);

  return (
    <div className={className ?? "h-full w-full"} style={{ position: "relative" }}>
      <div ref={containerRef} className="h-full w-full" />
      {showRadar && radarUnavailable && (
        <div className="glass-card absolute bottom-3 left-3 z-[1000] rounded-xl px-3 py-1.5 text-xs text-ink-muted">
          Rain radar temporarily unavailable
        </div>
      )}
    </div>
  );
}

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
