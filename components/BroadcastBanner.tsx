"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useNotificationPermission } from "@/hooks/useNotificationPermission";
import type { AlertDTO } from "@/lib/types";
import { STATUS_COLOR, STATUS_EMOJI, STATUS_LABEL } from "@/lib/types";

const POLL_MS = 2 * 60 * 1000;

export default function BroadcastBanner() {
  const notif = useNotificationPermission();
  const [top, setTop] = useState<AlertDTO | null>(null);
  const [dismissedId, setDismissedId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const res = await fetch("/api/alerts", { cache: "no-store" });
        if (!res.ok) return;
        const data = await res.json();
        if (!cancelled) setTop(data.alerts?.[0] ?? null);
      } catch {
        // Banner just stays hidden — never blocks the rest of the page.
      }
    }
    load();
    const interval = setInterval(load, POLL_MS);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, []);

  if (!top || top.id === dismissedId) return null;

  const color = STATUS_COLOR[top.status];

  return (
    <div role="status" className="glass-card animate-in flex items-start gap-3 rounded-2xl p-4">
      <span className="mt-0.5 text-lg" aria-hidden="true">
        {STATUS_EMOJI[top.status]}
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-xs font-semibold uppercase tracking-wide" style={{ color }}>
          {STATUS_LABEL[top.status]} · {top.road}
        </p>
        <p className="mt-0.5 text-sm text-ink">{top.message}</p>
        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
          <Link href="/alerts" className="text-xs font-medium text-teal">
            View all alerts
          </Link>
          {notif.permission === "default" && (
            <button type="button" onClick={notif.request} className="text-xs font-medium text-ink-muted hover:text-ink">
              🔔 Enable live alerts
            </button>
          )}
          {notif.permission === "granted" && <span className="text-xs text-ink-muted">🔔 Live alerts on</span>}
        </div>
      </div>
      <button
        type="button"
        onClick={() => setDismissedId(top.id)}
        aria-label="Dismiss"
        className="shrink-0 text-ink-muted hover:text-ink"
      >
        ✕
      </button>
    </div>
  );
}
