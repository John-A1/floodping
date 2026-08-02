"use client";

// FloodPing's location handling.
//
// A single getCurrentPosition() call is often a poor first fix — the very
// first reading (especially indoors, or on a cold GPS start) can easily be
// 100-300m off, which is exactly the kind of "pin is in the wrong place"
// problem real users hit. Instead this watches for a few seconds and keeps
// the BEST (lowest-accuracy-number) reading it sees, stopping early once
// accuracy is good enough or a timeout is hit — the same "best fix within
// a budget" approach Uber/Google Maps use, without ever silently trusting
// the very first coarse reading.

import { useCallback, useRef, useState } from "react";

export type GeoStatus = "idle" | "requesting" | "granted" | "denied" | "unsupported";

export type GeoState = {
  status: GeoStatus;
  lat: number | null;
  lon: number | null;
  /** Meters. Smaller is better. Always show this to the user when it
   * matters (e.g. before submitting a report) rather than presenting a
   * single coordinate as if it were exact. */
  accuracy: number | null;
  /** True while we're still trying to refine an initial (already-usable)
   * fix in the background. */
  improving: boolean;
};

// Lagos Island / CBD — sensible default center when location isn't shared.
export const LAGOS_FALLBACK = { lat: 6.455, lon: 3.3945 };

const GOOD_ENOUGH_ACCURACY_M = 25;
const MAX_WATCH_MS = 8000;

export function useGeolocation() {
  const [state, setState] = useState<GeoState>({
    status: "idle",
    lat: null,
    lon: null,
    accuracy: null,
    improving: false,
  });
  const watchIdRef = useRef<number | null>(null);
  const bestAccuracyRef = useRef<number>(Infinity);

  const stopWatching = useCallback(() => {
    if (watchIdRef.current !== null) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
  }, []);

  const request = useCallback(() => {
    if (typeof window === "undefined" || !("geolocation" in navigator)) {
      setState({ status: "unsupported", lat: null, lon: null, accuracy: null, improving: false });
      return;
    }

    stopWatching();
    bestAccuracyRef.current = Infinity;
    setState((s) => ({ ...s, status: "requesting", improving: false }));

    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        const { latitude, longitude, accuracy } = pos.coords;
        if (accuracy <= bestAccuracyRef.current) {
          bestAccuracyRef.current = accuracy;
          setState({
            status: "granted",
            lat: latitude,
            lon: longitude,
            accuracy,
            improving: accuracy > GOOD_ENOUGH_ACCURACY_M,
          });
        }
        if (accuracy <= GOOD_ENOUGH_ACCURACY_M) {
          stopWatching();
        }
      },
      () => {
        stopWatching();
        setState({ status: "denied", lat: null, lon: null, accuracy: null, improving: false });
      },
      { enableHighAccuracy: true, timeout: MAX_WATCH_MS, maximumAge: 0 }
    );

    setTimeout(() => {
      stopWatching();
      setState((s) => {
        // Two cases the normal callbacks might not have resolved:
        //   - still "requesting" (neither success nor error ever fired —
        //     seen on some browsers when the permission prompt is
        //     dismissed without an explicit choice) -> fall back to
        //     denied so the UI shows something instead of hanging forever.
        //   - "granted" but still refining -> just stop refining.
        if (s.status === "requesting") {
          return { status: "denied", lat: null, lon: null, accuracy: null, improving: false };
        }
        return s.status === "granted" ? { ...s, improving: false } : s;
      });
    }, MAX_WATCH_MS);
  }, [stopWatching]);

  const continueWithoutLocation = useCallback(() => {
    stopWatching();
    setState({ status: "denied", lat: null, lon: null, accuracy: null, improving: false });
  }, [stopWatching]);

  /** Lets a UI (e.g. the report location-confirm map) apply a manual pin
   * correction, overriding the raw GPS reading without touching status. */
  const setManualLocation = useCallback((lat: number, lon: number) => {
    setState((s) => ({ ...s, lat, lon, accuracy: 0, improving: false }));
  }, []);

  return { ...state, request, continueWithoutLocation, setManualLocation, fallback: LAGOS_FALLBACK };
}
