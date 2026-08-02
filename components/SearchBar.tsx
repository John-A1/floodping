"use client";

import { FormEvent, useState } from "react";
import type { ChatResponseDTO } from "@/lib/types";

const EXAMPLES = [
  { text: "Is Agege flooded?", icon: "📍" },
  { text: "Any floods near me?", icon: "🚨" },
  { text: "Is Ozumba Mbadiwe safe?", icon: "🌉" },
  { text: "I want to report flooding", icon: "📷" },
];

export default function SearchBar({
  deviceId,
  lat,
  lon,
  onResult,
}: {
  deviceId: string;
  lat?: number | null;
  lon?: number | null;
  onResult: (result: ChatResponseDTO) => void;
}) {
  const [value, setValue] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function ask(query: string) {
    const trimmed = query.trim();
    if (!trimmed || loading) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query: trimmed,
          deviceId,
          ...(typeof lat === "number" && typeof lon === "number" ? { lat, lon } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error ?? "Something went wrong. Please try again.");
        return;
      }
      onResult(data as ChatResponseDTO);
      setValue("");
    } catch {
      setError("Couldn't reach the intelligence layer. Check your connection and try again.");
    } finally {
      setLoading(false);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    ask(value);
  }

  return (
    <div className="glass-card-glow animate-in overflow-hidden rounded-3xl">
      <div className="flex items-center gap-2.5 border-b border-border px-5 py-3.5">
        <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-teal to-[#1D4ED8] text-white shadow-sm shadow-teal/25">
          🌊
        </span>
        <div>
          <p className="font-display text-sm font-semibold text-ink">Lagos Flood Intelligence</p>
          <p className="text-[11px] text-ink-muted">Real-time answers, grounded in live data</p>
        </div>
      </div>

      <div className="px-5 pb-4 pt-4 text-center">
        <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-teal/15 to-[#1D4ED8]/10 text-xl">
          🤖
        </span>
        <p className="mt-2 font-display text-base font-semibold text-ink">Ask floodping</p>
        <p className="mx-auto mt-1 max-w-[300px] text-xs leading-relaxed text-ink-muted">
          Ask about flood status on any monitored road or area in Lagos, backed by live weather and community reports.
        </p>
      </div>

      <div className="px-5 pb-3">
        <p className="mb-2 text-center text-[10px] font-semibold uppercase tracking-wide text-ink-muted">Preset quick actions</p>
        <div className="grid grid-cols-2 gap-2">
          {EXAMPLES.map((example) => (
            <button
              key={example.text}
              type="button"
              onClick={() => ask(example.text)}
              disabled={loading}
              className="glass-pill flex items-center gap-1.5 rounded-2xl px-3 py-2.5 text-left text-xs font-medium text-ink transition-transform active:scale-95 disabled:opacity-40"
            >
              <span aria-hidden="true">{example.icon}</span>
              <span className="truncate">{example.text}</span>
            </button>
          ))}
        </div>
      </div>

      <form onSubmit={handleSubmit} className="px-5 pb-5">
        <div className="flex items-center gap-2.5 border-b border-border pb-2.5 focus-within:border-teal">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" className="shrink-0 text-ink-muted">
            <circle cx="11" cy="11" r="7" />
            <path d="m21 21-4.3-4.3" strokeLinecap="round" />
          </svg>
          <input
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder="Ask about Lekki, Ikorodu, Third Mainland…"
            aria-label="Ask floodping about a road or destination in Lagos"
            className="caret-teal min-w-0 flex-1 bg-transparent text-sm text-ink placeholder:text-ink-muted focus:outline-none"
            maxLength={300}
          />
          <button
            type="submit"
            disabled={loading || !value.trim()}
            aria-label="Send"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-r from-teal to-[#38BDF8] text-white shadow-sm shadow-teal/25 transition-opacity disabled:opacity-40"
          >
            {loading ? (
              <span className="text-xs">…</span>
            ) : (
              <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
                <path d="M2 21l21-9L2 3v7l15 2-15 2z" />
              </svg>
            )}
          </button>
        </div>
        {error && <p className="mt-2 text-xs text-confirmed">{error}</p>}
      </form>
    </div>
  );
}
