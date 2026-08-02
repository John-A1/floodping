"use client";

import { FormEvent, useState } from "react";
import { useDeviceId } from "@/hooks/useDeviceId";
import { useNotificationPermission } from "@/hooks/useNotificationPermission";

export default function SettingsPage() {
  const deviceId = useDeviceId();
  const notif = useNotificationPermission();
  const [rating, setRating] = useState<"positive" | "negative" | null>(null);
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cleared, setCleared] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!rating) {
      setError("Choose 👍 or 👎 first.");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          responseId: "general-feedback",
          feedbackType: rating,
          reason: message.trim() ? "other" : undefined,
          deviceId,
        }),
      });
      if (!res.ok) {
        const data = await res.json();
        setError(data?.error ?? "Could not send feedback right now.");
        return;
      }
      setSent(true);
      setMessage("");
      setRating(null);
    } catch {
      setError("floodping couldn't reach the server. Check your connection and try again.");
    } finally {
      setSubmitting(false);
    }
  }

  function clearLocalData() {
    try {
      window.localStorage.removeItem("floodping_device_id");
      window.localStorage.removeItem("floodping_onboarded");
      window.localStorage.removeItem("floodping_broadcast_seen");
    } catch {
      // Nothing to clear in private browsing anyway.
    }
    setCleared(true);
  }

  return (
    <main className="mx-auto max-w-lg px-4 pb-8 pt-6">
      <h1 className="font-display text-xl font-bold text-ink">Settings</h1>

      <section className="glass-card mt-5 flex flex-col items-center rounded-2xl p-6 text-center">
        <img src="/brand/logo.webp" alt="floodping" className="h-20 w-20 rounded-2xl" />
        <p className="mt-3 font-display text-lg font-semibold text-ink">floodping</p>
        <p className="text-xs font-medium uppercase tracking-wide text-teal">Your intelligent flood alert agent</p>
      </section>

      <section className="glass-card mt-3 rounded-2xl p-4">
        <p className="font-display text-sm font-semibold text-ink">About floodping</p>
        <p className="mt-1 text-sm text-ink-muted">
          Live flood intelligence for Lagos roads, built from weather data, historical hotspot research, and community
          reports. floodping shows what the evidence supports, never more.
        </p>
      </section>

      <section className="glass-card mt-3 rounded-2xl p-4">
        <p className="font-display text-sm font-semibold text-ink">Privacy</p>
        <p className="mt-1 text-sm text-ink-muted">
          No accounts, no names, no emails. Each browser gets one anonymous ID, stored only on your device, used solely
          to prevent spam. Location is only checked when you allow it, for the specific request you make.
        </p>
        <button
          type="button"
          onClick={clearLocalData}
          className="mt-3 rounded-xl border border-border px-3 py-1.5 text-xs font-medium text-ink-muted hover:text-ink"
        >
          {cleared ? "Cleared ✓" : "Clear my local data"}
        </button>
      </section>

      <section className="glass-card mt-3 rounded-2xl p-4">
        <p className="font-display text-sm font-semibold text-ink">Live alerts</p>
        <p className="mt-1 text-sm text-ink-muted">
          Get a browser notification when a road near you newly becomes watched or confirmed flooded, while floodping is
          open.
        </p>
        {notif.permission === "granted" ? (
          <span className="mt-3 inline-block rounded-xl bg-teal/15 px-3 py-1.5 text-xs font-medium text-teal">🔔 Enabled</span>
        ) : notif.permission === "unsupported" ? (
          <span className="mt-3 inline-block text-xs text-ink-muted">Not supported on this browser.</span>
        ) : (
          <button type="button" onClick={notif.request} className="mt-3 rounded-xl bg-gradient-to-r from-teal to-[#38BDF8] px-3.5 py-2 text-xs font-semibold text-white shadow-sm shadow-teal/25">
            Enable live alerts
          </button>
        )}
      </section>

      <section className="glass-card mt-3 rounded-2xl p-4">
        <p className="font-display text-sm font-semibold text-ink">Send feedback</p>
        <p className="mt-1 text-sm text-ink-muted">
          Feedback on a specific answer lives right on that response card — 👍/👎. Use this for feedback on floodping
          overall.
        </p>

        {sent ? (
          <p className="mt-3 text-sm text-teal">Thanks — this helps floodping improve.</p>
        ) : (
          <form onSubmit={handleSubmit} className="mt-3 space-y-3">
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setRating("positive")}
                className={`flex-1 rounded-xl border py-2.5 text-lg ${rating === "positive" ? "border-teal bg-teal/10" : "border-border"}`}
              >
                👍
              </button>
              <button
                type="button"
                onClick={() => setRating("negative")}
                className={`flex-1 rounded-xl border py-2.5 text-lg ${rating === "negative" ? "border-confirmed bg-confirmed/10" : "border-border"}`}
              >
                👎
              </button>
            </div>
            <textarea
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              maxLength={500}
              rows={3}
              placeholder="Anything specific you'd like floodping to know? (optional)"
              className="w-full rounded-xl border border-border bg-white/60 p-3 text-sm text-ink placeholder:text-ink-muted focus:outline-none focus:border-teal/60"
            />
            {error && <p className="text-sm text-confirmed">{error}</p>}
            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-xl bg-gradient-to-r from-teal to-[#38BDF8] py-2.5 text-sm font-semibold text-white shadow-sm shadow-teal/25 disabled:opacity-50"
            >
              {submitting ? "Sending…" : "Send feedback"}
            </button>
          </form>
        )}
      </section>
    </main>
  );
}
