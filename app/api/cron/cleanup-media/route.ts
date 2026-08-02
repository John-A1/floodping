import { NextRequest, NextResponse } from "next/server";
import { cleanupOldReportMedia } from "@/lib/storage";

// floodping — scheduled media cleanup
//
// Deletes report photos/videos older than MEDIA_RETENTION_DAYS (default 7)
// — report rows themselves are kept (tiny text, and irrelevant to live
// confidence after a few hours anyway; only the files cost real storage).
//
// IMPORTANT: Vercel Cron always invokes routes with GET, never POST — so
// both methods run the same authenticated cleanup here. This also still
// works with a manual `curl -X POST` (VPS cron, GitHub Actions, etc.).
//
// Auth: set CRON_SECRET yourself in your environment. On Vercel, set it
// in Project Settings -> Environment Variables — Vercel automatically
// sends that same value as the Authorization header when it triggers this
// route on schedule, so no extra wiring is needed beyond setting the var.

async function runCleanup(request: NextRequest): Promise<NextResponse> {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return NextResponse.json(
      { error: "CRON_SECRET is not configured — refusing to run cleanup." },
      { status: 500 }
    );
  }

  const auth = request.headers.get("authorization");
  if (auth !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  const retentionDays = Number(process.env.MEDIA_RETENTION_DAYS) || 7;
  const result = await cleanupOldReportMedia(retentionDays);

  return NextResponse.json({
    ok: true,
    retentionDays,
    mediaCleaned: result.cleaned,
    ranAt: new Date().toISOString(),
  });
}

export async function GET(request: NextRequest) {
  return runCleanup(request);
}

export async function POST(request: NextRequest) {
  return runCleanup(request);
}