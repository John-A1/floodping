"use client";

import { ChangeEvent, FormEvent, useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { useGeolocation } from "@/hooks/useGeolocation";
import { useDeviceId } from "@/hooks/useDeviceId";
import { STATUS_COLOR, STATUS_LABEL, REPORT_TYPE_ICON, REPORT_TYPE_LABEL, type FloodStatus, type ReportPublicDTO } from "@/lib/types";

const LocationConfirmMap = dynamic(() => import("@/components/LocationConfirmMap"), {
  ssr: false,
  loading: () => <div className="h-full w-full animate-pulse bg-surface-2" />,
});

const REPORT_TYPES: ReportPublicDTO["reportType"][] = ["ROAD_DRY", "MINOR_FLOOD", "MODERATE_FLOOD", "SEVERE_FLOOD"];

const PHOTO_MAX_BYTES = 5 * 1024 * 1024;
const VIDEO_MAX_BYTES = 20 * 1024 * 1024;
const VIDEO_MAX_SECONDS = 20;

type SubmitResult = {
  nearestRoad: { name: string; area: string; distanceKm: number };
  reportedNear: string | null;
  updatedAssessment: { status: FloodStatus; confidence: string } | null;
  mediaVerification: { looksLikeFlood: boolean; aiConfidence: string; note: string } | null;
};

export default function ReportPage() {
  const geo = useGeolocation();
  const deviceId = useDeviceId();

  // The pin the report will actually submit with. Derived, not
  // effect-synced: it follows the GPS fix while it's still refining, and
  // the moment the person drags/taps to correct it, their correction
  // takes over completely — this is the direct fix for "the pin didn't
  // match my real location": GPS is a starting point to confirm, never a
  // silent final answer.
  const [manualPin, setManualPin] = useState<{ lat: number; lon: number } | null>(null);
  const manuallyAdjusted = manualPin !== null;
  const pinLat = manualPin?.lat ?? (geo.status === "granted" ? geo.lat : null);
  const pinLon = manualPin?.lon ?? (geo.status === "granted" ? geo.lon : null);

  const [reportType, setReportType] = useState<string>("");
  const [notes, setNotes] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [result, setResult] = useState<SubmitResult | null>(null);

  useEffect(() => {
    geo.request();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function handlePinChange(lat: number, lon: number) {
    setManualPin({ lat, lon });
  }

  async function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    const picked = e.target.files?.[0] ?? null;
    setFileError(null);
    setFile(null);
    if (!picked) return;

    const isPhoto = picked.type.startsWith("image/");
    const isVideo = picked.type.startsWith("video/");

    if (!isPhoto && !isVideo) {
      setFileError("Upload one photo or one video.");
      return;
    }
    if (isPhoto && picked.size > PHOTO_MAX_BYTES) {
      setFileError("Photos must be 5MB or smaller.");
      return;
    }
    if (isVideo && picked.size > VIDEO_MAX_BYTES) {
      setFileError("Videos must be 20MB or smaller.");
      return;
    }

    if (isVideo) {
      const durationOk = await new Promise<boolean>((resolve) => {
        const video = document.createElement("video");
        video.preload = "metadata";
        const url = URL.createObjectURL(picked);
        video.src = url;
        video.onloadedmetadata = () => {
          URL.revokeObjectURL(url);
          resolve(video.duration <= VIDEO_MAX_SECONDS);
        };
        video.onerror = () => {
          URL.revokeObjectURL(url);
          resolve(false);
        };
      });
      if (!durationOk) {
        setFileError(`Videos must be ${VIDEO_MAX_SECONDS} seconds or shorter.`);
        return;
      }
    }

    setFile(picked);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (pinLat === null || pinLon === null) {
      setSubmitError("Location needs to be set — allow location, or drag the pin on the map above.");
      return;
    }
    if (!reportType) {
      setSubmitError("Choose what best describes the road condition.");
      return;
    }

    setSubmitting(true);
    setSubmitError(null);

    const form = new FormData();
    form.set("deviceId", deviceId);
    form.set("lat", String(pinLat));
    form.set("lng", String(pinLon));
    // 0 = user manually placed/corrected the pin, treat as exact. Otherwise
    // pass along the GPS reading's own accuracy so it's never presented
    // as more precise than it actually is.
    form.set("accuracyM", manuallyAdjusted ? "0" : String(geo.accuracy ?? ""));
    form.set("reportType", reportType);
    if (notes.trim()) form.set("notes", notes.trim());
    if (file) form.set("media", file);

    try {
      const res = await fetch("/api/report", { method: "POST", body: form });
      const data = await res.json();
      if (!res.ok) {
        setSubmitError(data?.error ?? "Could not submit report. Please try again.");
        return;
      }
      setResult({
        nearestRoad: data.nearestRoad,
        reportedNear: data.reportedNear ?? null,
        updatedAssessment: data.updatedAssessment,
        mediaVerification: data.mediaVerification ?? null,
      });
      setReportType("");
      setNotes("");
      setFile(null);
      setManualPin(null);
    } catch {
      setSubmitError("floodping couldn't reach the server. Check your connection and try again.");
    } finally {
      setSubmitting(false);
    }
  }

  if (result) {
    const color = result.updatedAssessment ? STATUS_COLOR[result.updatedAssessment.status] : "#94A3B8";
    return (
      <main className="mx-auto max-w-lg px-4 pb-8 pt-6">
        <div className="glass-card animate-in rounded-3xl p-6 text-center">
          <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-teal/15 text-2xl">✓</div>
          <h1 className="font-display text-lg font-semibold text-ink">Report submitted</h1>
          {result.reportedNear && (
            <p className="mt-1 text-sm text-ink-muted">
              Near <strong className="text-ink">{result.reportedNear}</strong>
            </p>
          )}
          <p className="mt-1 text-sm text-ink-muted">
            Attached to <strong className="text-ink">{result.nearestRoad.name}</strong> ({result.nearestRoad.distanceKm.toFixed(1)} km away).
          </p>
          {result.updatedAssessment && (
            <span className="mt-3 inline-block rounded-full px-3 py-1 text-xs font-semibold" style={{ backgroundColor: `${color}1A`, color }}>
              Updated status: {STATUS_LABEL[result.updatedAssessment.status]}
            </span>
          )}
          {result.mediaVerification && (
            <p className="mt-3 rounded-xl bg-surface-2 p-2.5 text-xs text-ink-muted">
              Automated photo check ({result.mediaVerification.aiConfidence} confidence): {result.mediaVerification.note}{" "}
              This is one signal among several, not a verdict on your report.
            </p>
          )}
          <button
            type="button"
            onClick={() => setResult(null)}
            className="mt-5 block w-full rounded-2xl bg-gradient-to-r from-teal to-[#38BDF8] py-3 text-sm font-semibold text-white shadow-lg shadow-teal/20"
          >
            Submit another report
          </button>
        </div>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-lg px-4 pb-8 pt-6">
      <h1 className="font-display text-xl font-bold text-ink">Report flood</h1>
      <p className="mt-1 text-sm text-ink-muted">Help validate live conditions on Lagos roads.</p>

      <form onSubmit={handleSubmit} className="mt-5 space-y-5">
        <div>
          <div className="mb-2 flex items-center justify-between">
            <label className="text-sm font-medium text-ink">Location</label>
            {geo.status === "granted" && geo.accuracy !== null && !manuallyAdjusted && (
              <span className={`text-xs font-medium ${geo.accuracy > 75 ? "text-amber" : "text-teal"}`}>
                {geo.improving ? "Refining… " : ""}±{Math.round(geo.accuracy)}m
              </span>
            )}
          </div>

          <div className="glass-card overflow-hidden rounded-2xl">
            <div className="h-52 w-full">
              <LocationConfirmMap
                lat={pinLat ?? geo.fallback.lat}
                lon={pinLon ?? geo.fallback.lon}
                accuracy={manuallyAdjusted || geo.status !== "granted" ? 0 : geo.accuracy}
                onChange={handlePinChange}
              />
            </div>
            <p className="px-3.5 py-2.5 text-xs text-ink-muted">
              {manuallyAdjusted
                ? "Using your chosen pin location."
                : geo.status === "granted"
                  ? "GPS isn't always exact — drag the pin (or tap the map) if this isn't quite right."
                  : "Drag the pin (or tap the map) to set your location — or allow location in your browser for an automatic starting point."}
            </p>
          </div>
        </div>

        <fieldset>
          <legend className="mb-2 text-sm font-medium text-ink">What best describes the road flooding?</legend>
          <div className="grid grid-cols-4 gap-2">
            {REPORT_TYPES.map((t) => (
              <label
                key={t}
                className={`glass-card flex cursor-pointer flex-col items-center gap-1.5 rounded-2xl py-3.5 text-center transition-transform active:scale-95 ${
                  reportType === t ? "ring-2 ring-teal" : ""
                }`}
              >
                <input
                  type="radio"
                  name="reportType"
                  value={t}
                  checked={reportType === t}
                  onChange={(e) => setReportType(e.target.value)}
                  className="sr-only"
                />
                <span className="text-xl" aria-hidden="true">
                  {REPORT_TYPE_ICON[t]}
                </span>
                <span className="text-[10px] font-medium text-ink-muted">{REPORT_TYPE_LABEL[t].split(" ")[0]}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <div>
          <div className="mb-2 flex items-center justify-between">
            <label htmlFor="media" className="text-sm font-medium text-ink">
              Upload evidence
            </label>
            <span className="rounded-full bg-surface-2 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-ink-muted">
              Optional
            </span>
          </div>
          <div className="glass-card rounded-2xl p-3">
            <input
              id="media"
              type="file"
              accept="image/jpeg,image/png,image/webp,video/mp4,video/webm,video/quicktime"
              onChange={handleFileChange}
              className="block w-full text-sm text-ink-muted file:mr-3 file:rounded-xl file:border-0 file:bg-surface-2 file:px-3 file:py-2 file:text-sm file:text-ink"
            />
          </div>
          <p className="mt-1 text-xs text-ink-muted">You can submit without a photo or video — GPS and a condition are all that&apos;s required. Photos up to 5MB, videos up to 20 seconds and 20MB.</p>
          {file && <p className="mt-1 text-xs text-teal">{file.name} ready to upload</p>}
          {fileError && <p className="mt-1 text-xs text-confirmed">{fileError}</p>}
        </div>

        <div>
          <label htmlFor="notes" className="mb-2 block text-sm font-medium text-ink">
            Notes (optional)
          </label>
          <textarea
            id="notes"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            maxLength={500}
            rows={3}
            placeholder="Anything else useful — depth, blocked lanes, etc."
            className="glass-card w-full rounded-2xl p-3.5 text-sm text-ink placeholder:text-ink-muted focus:outline-none"
          />
        </div>

        {submitError && <p className="text-sm text-confirmed">{submitError}</p>}

        <button
          type="submit"
          disabled={submitting}
          className="w-full rounded-2xl bg-gradient-to-r from-teal to-[#38BDF8] py-3.5 text-sm font-semibold text-white shadow-lg shadow-teal/20 disabled:opacity-50"
        >
          {submitting ? "Submitting…" : "Submit report"}
        </button>
      </form>
    </main>
  );
}
