"use client";

import { useState } from "react";
import type { ChatResponseDTO, FloodStatus, StormLevel } from "@/lib/types";
import { STATUS_COLOR, STATUS_EMOJI, STATUS_LABEL, STORM_EMOJI, STORM_LABEL } from "@/lib/types";

const REASONS: { value: string; label: string }[] = [
  { value: "wrong_location", label: "Wrong location" },
  { value: "road_dry", label: "Road is actually dry" },
  { value: "flood_worse", label: "Flooding is worse than shown" },
  { value: "other", label: "Other" },
];

export default function ChatResponseCard({ result, deviceId }: { result: ChatResponseDTO; deviceId: string }) {
  const [feedbackSent, setFeedbackSent] = useState<"positive" | "negative" | null>(null);
  const [showReasons, setShowReasons] = useState(false);

  async function sendFeedback(type: "positive" | "negative", reason?: string) {
    setFeedbackSent(type);
    setShowReasons(false);
    try {
      await fetch("/api/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ responseId: result.responseId, feedbackType: type, reason, deviceId }),
      });
    } catch {
      // Feedback is best-effort — never block the UI on it.
    }
  }

  const status = result.destinationState as FloodStatus | null;
  const stormLevel = result.stormLevel as StormLevel | null;
  const accentColor = status ? STATUS_COLOR[status] : "#94A3B8";

  return (
    <div className="glass-card animate-in overflow-hidden rounded-3xl">
      <div className="p-5">
        <div className="flex items-start justify-between gap-3">
          <p className="font-display text-base font-semibold text-ink">📍 {result.destination}</p>
          <div className="flex shrink-0 flex-col items-end gap-1">
            {status && (
              <span
                className="flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold"
                style={{ backgroundColor: `${accentColor}1A`, color: accentColor }}
              >
                {STATUS_EMOJI[status]} {STATUS_LABEL[status].toUpperCase()}
              </span>
            )}
            {stormLevel && (
              <span className="flex items-center gap-1 rounded-full bg-surface-2 px-2.5 py-1 text-[11px] font-medium text-ink-muted">
                {STORM_EMOJI[stormLevel]} {STORM_LABEL[stormLevel]}
              </span>
            )}
          </div>
        </div>

        <p className="mt-2.5 text-[15px] leading-relaxed text-ink">{result.answer}</p>

        {result.deepLink && (
          <a href={result.deepLink} className="mt-3 inline-block rounded-xl bg-teal px-3.5 py-2 text-xs font-semibold text-white">
            Open Report →
          </a>
        )}

        {result.confidenceBand && (
          <p className="mt-3 text-xs text-ink-muted">
            Confidence: <span className="font-medium text-ink">{result.confidenceBand}</span>
          </p>
        )}

        {result.evidenceSummary.length > 0 && (
          <div className="mt-2 space-y-1">
            <p className="text-xs font-medium text-ink-muted">Evidence</p>
            <ul className="space-y-0.5">
              {result.evidenceSummary.map((line, i) => (
                <li key={i} className="flex gap-1.5 text-xs text-ink-muted">
                  <span className="text-teal">•</span>
                  <span>{line}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {result.recommendation && (
          <div className="mt-3 rounded-xl bg-surface-2 px-3 py-2.5">
            <p className="text-xs font-medium text-ink-muted">Recommendation</p>
            <p className="mt-0.5 text-sm text-ink">{result.recommendation}</p>
          </div>
        )}
      </div>

      <div className="flex items-center justify-between border-t border-border px-5 py-3">
        <span className="text-xs text-ink-muted">Was this accurate?</span>
        {feedbackSent ? (
          <span className="text-xs font-medium text-teal">Thanks for the feedback</span>
        ) : (
          <div className="relative flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => sendFeedback("positive")}
              aria-label="Accurate"
              className="rounded-full px-2 py-1 text-base transition-transform active:scale-90 hover:bg-surface-2"
            >
              👍
            </button>
            <button
              type="button"
              onClick={() => setShowReasons((s) => !s)}
              aria-label="Not accurate"
              className="rounded-full px-2 py-1 text-base transition-transform active:scale-90 hover:bg-surface-2"
            >
              👎
            </button>
            {showReasons && (
              <div className="glass-card absolute right-0 top-full z-10 mt-1 w-48 rounded-2xl p-1.5">
                {REASONS.map((r) => (
                  <button
                    key={r.value}
                    type="button"
                    onClick={() => sendFeedback("negative", r.value)}
                    className="block w-full rounded-xl px-2.5 py-1.5 text-left text-xs text-ink-muted hover:bg-surface-2 hover:text-ink"
                  >
                    {r.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
