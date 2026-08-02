import { NextRequest, NextResponse } from "next/server";
import { nearestRoad } from "@/lib/roads";
import { assessRoad } from "@/lib/confidence";
import { getRoadWeatherSnapshot } from "@/lib/weather";
import { getRiverDischargeSnapshot } from "@/lib/river-discharge";
import { addReport, getReports, type ReportRecord, type ReportType, type MediaVerification } from "@/lib/storage";
import { saveReportMedia } from "@/lib/media-storage";
import { checkRateLimit, clientKeyFrom } from "@/lib/rate-limit";
import { verifyFloodPhoto } from "@/lib/groq";
import { reverseGeocodeLagos } from "@/lib/geocode";

const REPORT_TYPES: ReportType[] = ["ROAD_DRY", "MINOR_FLOOD", "MODERATE_FLOOD", "SEVERE_FLOOD"];

const PHOTO_MAX_BYTES = 5 * 1024 * 1024; // 5MB
const VIDEO_MAX_BYTES = 20 * 1024 * 1024; // 20MB
const MAX_NOTES_LENGTH = 500;

// Only Lagos-plausible attachment radius — a report 30km from any
// monitored road shouldn't silently skew that road's confidence score.
const ATTACH_RADIUS_KM = 3;

const PHOTO_EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

const VIDEO_EXTENSIONS: Record<string, string> = {
  "video/mp4": "mp4",
  "video/webm": "webm",
  "video/quicktime": "mov",
};

export async function POST(request: NextRequest) {
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ error: "Invalid form submission." }, { status: 400 });
  }

  const deviceId = String(form.get("deviceId") ?? "").trim() || null;
  const rateLimitKey = clientKeyFrom(request, deviceId);
  const rl = checkRateLimit(`report:${rateLimitKey}`, 5, 60 * 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "You've reached the hourly limit for reports. Please try again later." },
      { status: 429 }
    );
  }

  const latRaw = form.get("lat");
  const lngRaw = form.get("lng");
  const lat = typeof latRaw === "string" && latRaw.trim() ? Number(latRaw) : NaN;
  const lng = typeof lngRaw === "string" && lngRaw.trim() ? Number(lngRaw) : NaN;
  const accuracyRaw = form.get("accuracyM");
  const accuracyM =
    typeof accuracyRaw === "string" && accuracyRaw.trim() && Number.isFinite(Number(accuracyRaw))
      ? Number(accuracyRaw)
      : null;
  const reportType = String(form.get("reportType") ?? "") as ReportType;
  const notesRaw = form.get("notes");
  const notes = typeof notesRaw === "string" ? notesRaw.trim().slice(0, MAX_NOTES_LENGTH) : null;

  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    return NextResponse.json({ error: "A valid GPS location is required to submit a report." }, { status: 400 });
  }
  if (!REPORT_TYPES.includes(reportType)) {
    return NextResponse.json({ error: "Choose what best describes the road condition." }, { status: 400 });
  }
  if (!deviceId) {
    return NextResponse.json({ error: "Missing device identity." }, { status: 400 });
  }

  // --- Single-upload rule: exactly one photo OR one video, never both ---
  const mediaEntry = form.get("media");
  let mediaPath: string | null = null;
  let mediaType: "photo" | "video" | null = null;
  let mediaVerification: MediaVerification = null;

  if (mediaEntry instanceof File && mediaEntry.size > 0) {
    const isPhoto = mediaEntry.type in PHOTO_EXTENSIONS;
    const isVideo = mediaEntry.type in VIDEO_EXTENSIONS;

    if (!isPhoto && !isVideo) {
      return NextResponse.json(
        { error: "Unsupported file type. Upload one JPEG/PNG/WebP photo or one MP4/WebM/MOV video." },
        { status: 400 }
      );
    }
    if (isPhoto && mediaEntry.size > PHOTO_MAX_BYTES) {
      return NextResponse.json({ error: "Photos must be 5MB or smaller." }, { status: 400 });
    }
    if (isVideo && mediaEntry.size > VIDEO_MAX_BYTES) {
      return NextResponse.json(
        { error: "Videos must be 20MB or smaller and 20 seconds or shorter." },
        { status: 400 }
      );
    }

    try {
      const ext = isPhoto ? PHOTO_EXTENSIONS[mediaEntry.type] : VIDEO_EXTENSIONS[mediaEntry.type];
      const filename = `${crypto.randomUUID()}.${ext}`;
      const buffer = Buffer.from(await mediaEntry.arrayBuffer());

      // Goes to Supabase Storage if configured, else local disk — see
      // lib/media-storage.ts. Either way we get back a URL/path the
      // client can render directly.
      mediaPath = await saveReportMedia(buffer, filename, mediaEntry.type);
      mediaType = isPhoto ? "photo" : "video";

      // Vision-based verification is PHOTO ONLY (no frame-extraction
      // pipeline for video in this build) and is always a soft signal —
      // see lib/groq.ts and lib/confidence.ts's reportWeight(). A failed
      // or unavailable check simply leaves mediaVerification null; it
      // never blocks submission. Runs from the same in-memory buffer
      // that was just uploaded, not a re-read from storage.
      if (isPhoto) {
        const dataUri = `data:${mediaEntry.type};base64,${buffer.toString("base64")}`;
        const verification = await verifyFloodPhoto(dataUri);
        if (verification) {
          mediaVerification = {
            looksLikeFlood: verification.looksLikeFlood,
            aiConfidence: verification.aiConfidence,
            note: verification.note,
          };
        }
      }
    } catch {
      return NextResponse.json({ error: "Could not save the upload. Please try again." }, { status: 500 });
    }
  }

  const { road, distanceKm } = nearestRoad(lat, lng);
  const attachedRoadId = distanceKm <= ATTACH_RADIUS_KM ? road.id : null;

  // Turn the raw GPS point into something a person actually reads — never
  // show coordinates back to the submitter. Falls back to null (UI shows
  // nothing extra, never numbers) if geocoding is unavailable.
  const reverseGeo = await reverseGeocodeLagos(lat, lng);
  const areaLabel = reverseGeo?.area ?? reverseGeo?.label ?? null;

  const report: ReportRecord = {
    id: crypto.randomUUID(),
    roadId: attachedRoadId,
    distanceKm: Number(distanceKm.toFixed(2)),
    accuracyM,
    lat,
    lng,
    reportType,
    notes,
    mediaPath,
    mediaType,
    mediaVerification,
    deviceId,
    createdAt: new Date().toISOString(),
  };

  await addReport(report);

  // Recompute the affected hotspot immediately so the submitter sees the
  // effect of their report right away (event-driven, not stale).
  let updatedAssessment = null;
  if (attachedRoadId) {
    const weatherByRoad = await getRoadWeatherSnapshot();
    const dischargeByRoad = await getRiverDischargeSnapshot();
    const reports = await getReports();
    updatedAssessment = assessRoad(road, weatherByRoad[road.id], reports, dischargeByRoad[road.id]);
  }

  return NextResponse.json({
    report,
    nearestRoad: { name: road.name, area: road.area, distanceKm: Number(distanceKm.toFixed(2)) },
    reportedNear: areaLabel,
    updatedAssessment,
    mediaVerification,
  });
}
