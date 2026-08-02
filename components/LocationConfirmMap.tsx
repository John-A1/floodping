"use client";

import "leaflet/dist/leaflet.css";
import { useEffect, useRef } from "react";
import L from "leaflet";

export default function LocationConfirmMap({
  lat,
  lon,
  accuracy,
  onChange,
}: {
  lat: number;
  lon: number;
  accuracy: number | null;
  onChange: (lat: number, lon: number) => void;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const circleRef = useRef<L.Circle | null>(null);
  const onChangeRef = useRef(onChange);
  useEffect(() => {
    onChangeRef.current = onChange;
  });

  // Initialize once.
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [lat, lon],
      zoom: 17,
      zoomControl: true,
    });

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: "&copy; OpenStreetMap contributors",
    }).addTo(map);

    const icon = L.divIcon({
      className: "",
      html:
        '<div style="width:24px;height:24px;border-radius:9999px;background:#2563EB;border:3px solid #ffffff;' +
        'box-shadow:0 3px 10px rgba(15,23,42,0.35)"></div>',
      iconSize: [24, 24],
      iconAnchor: [12, 12],
    });

    const marker = L.marker([lat, lon], { icon, draggable: true, autoPan: true });
    marker.addTo(map);
    marker.on("dragend", () => {
      const pos = marker.getLatLng();
      onChangeRef.current(pos.lat, pos.lng);
    });
    markerRef.current = marker;

    // Tapping anywhere on the map also moves the pin — more forgiving
    // than requiring a precise drag gesture on mobile.
    map.on("click", (e: L.LeafletMouseEvent) => {
      marker.setLatLng(e.latlng);
      onChangeRef.current(e.latlng.lat, e.latlng.lng);
    });

    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keep marker + accuracy circle synced to the current (possibly
  // GPS-refined, possibly user-dragged) coordinates.
  useEffect(() => {
    if (markerRef.current) {
      markerRef.current.setLatLng([lat, lon]);
    }
    if (mapRef.current) {
      mapRef.current.panTo([lat, lon], { animate: true });
    }
    if (circleRef.current) {
      circleRef.current.remove();
      circleRef.current = null;
    }
    if (accuracy && mapRef.current) {
      circleRef.current = L.circle([lat, lon], {
        radius: accuracy,
        color: "#2563EB",
        weight: 1,
        fillColor: "#2563EB",
        fillOpacity: 0.08,
      }).addTo(mapRef.current);
    }
  }, [lat, lon, accuracy]);

  return <div ref={containerRef} className="h-full w-full" />;
}
