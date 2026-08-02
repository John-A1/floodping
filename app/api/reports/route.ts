import { NextResponse } from "next/server";
import { getReports } from "@/lib/storage";

// Recent, public-safe view of community reports for the map's "Recent
// Reports" layer. Strips deviceId — that's an internal rate-limiting/
// trust signal, never something other users should see.
const WINDOW_MS = 6 * 60 * 60 * 1000; // last 6 hours

export async function GET() {
  const all = await getReports();
  const cutoff = Date.now() - WINDOW_MS;

  const recent = all
    .filter((r) => new Date(r.createdAt).getTime() >= cutoff)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, 50)
    .map((r) => ({
      id: r.id,
      roadId: r.roadId,
      lat: r.lat,
      lng: r.lng,
      accuracyM: r.accuracyM,
      reportType: r.reportType,
      notes: r.notes,
      mediaPath: r.mediaPath,
      mediaType: r.mediaType,
      mediaVerification: r.mediaVerification,
      createdAt: r.createdAt,
    }));

  return NextResponse.json({ reports: recent });
}
