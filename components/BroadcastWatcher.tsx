"use client";

// floodping — Broadcast Agent (client-side equivalent)
//
// The handbook's Broadcast Agent pushes geofenced notifications from a
// server. Without a provisioned push backend (VAPID keys + subscription
// store), this is a foreground/open-tab broadcast: it polls live alerts
// and fires real browser Notifications for roads that just became
// VALIDATING or CONFIRMED. It runs at the layout level so it keeps
// watching no matter which screen the user is on, but — being
// foreground-only — it will NOT wake a fully closed tab. That's a real
// limitation, not hidden: see the visual banner (components/
// BroadcastBanner.tsx) and README for the background-push upgrade path.

import { useEffect } from "react";
import { useNotificationPermission } from "@/hooks/useNotificationPermission";
import type { AlertDTO, FloodStatus } from "@/lib/types";

const POLL_MS = 2 * 60 * 1000;
const SEEN_KEY = "floodping_broadcast_seen";
const SEVERITY_RANK: Record<FloodStatus, number> = { SAFE: 0, WATCHING: 1, VALIDATING: 2, CONFIRMED: 3 };
const NOTIFY_THRESHOLD = SEVERITY_RANK.VALIDATING;

function readSeen(): Record<string, string> {
  try {
    return JSON.parse(window.localStorage.getItem(SEEN_KEY) || "{}");
  } catch {
    return {};
  }
}

function writeSeen(seen: Record<string, string>) {
  try {
    window.localStorage.setItem(SEEN_KEY, JSON.stringify(seen));
  } catch {
    // Private browsing / storage disabled — broadcasts just won't dedupe
    // across reloads. Non-fatal.
  }
}

export default function BroadcastWatcher() {
  const { permission } = useNotificationPermission();

  useEffect(() => {
    if (permission !== "granted") return;
    let cancelled = false;

    async function poll() {
      try {
        const res = await fetch("/api/alerts", { cache: "no-store" });
        if (!res.ok) return;
        const data = await res.json();
        const alerts: AlertDTO[] = data.alerts ?? [];
        if (cancelled) return;

        const seen = readSeen();
        let changed = false;

        for (const a of alerts) {
          if (SEVERITY_RANK[a.status] >= NOTIFY_THRESHOLD && seen[a.id] !== a.status) {
            try {
              new Notification(`floodping: ${a.road}`, {
                body: a.message,
                tag: a.id, // replaces any earlier notification for the same road
              });
            } catch {
              // Some platforms (notably iOS Safari outside a PWA) don't
              // support the Notification constructor — fail silently.
            }
            seen[a.id] = a.status;
            changed = true;
          }
        }

        // Roads that recovered to SAFE/WATCHING should be re-notifiable
        // if they escalate again later.
        for (const id of Object.keys(seen)) {
          const stillActive = alerts.find((a) => a.id === id);
          if (!stillActive || SEVERITY_RANK[stillActive.status] < NOTIFY_THRESHOLD) {
            delete seen[id];
            changed = true;
          }
        }

        if (changed) writeSeen(seen);
      } catch {
        // Broadcast is best-effort — never throw from a background poll.
      }
    }

    poll();
    const interval = setInterval(poll, POLL_MS);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [permission]);

  return null;
}
