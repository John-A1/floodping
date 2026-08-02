"use client";

// FloodPing has no accounts. Every browser gets one anonymous UUID stored
// in localStorage, used only for rate limiting and (in a full production
// build) trust scoring. Nothing personally identifying is ever collected.

import { useEffect, useState } from "react";

const STORAGE_KEY = "floodping_device_id";

function readOrCreateDeviceId(): string {
  if (typeof window === "undefined") return "";
  try {
    const existing = window.localStorage.getItem(STORAGE_KEY);
    if (existing) return existing;
    const created = crypto.randomUUID();
    window.localStorage.setItem(STORAGE_KEY, created);
    return created;
  } catch {
    // Private browsing / storage disabled — fall back to a per-session id.
    return crypto.randomUUID();
  }
}

export function useDeviceId(): string {
  const [id, setId] = useState("");
  useEffect(() => {
    // Reads an external system (localStorage) once on mount, after
    // hydration — intentionally not derivable during render, since it
    // must stay identical between server and first client paint.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setId(readOrCreateDeviceId());
  }, []);
  return id;
}
