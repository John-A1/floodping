import { NextRequest, NextResponse } from "next/server";
import { addFeedback, type FeedbackRecord } from "@/lib/storage";
import { checkRateLimit, clientKeyFrom } from "@/lib/rate-limit";

const REASONS = ["wrong_location", "road_dry", "flood_worse", "unsafe_route", "other"] as const;

export async function POST(request: NextRequest) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const record = (body ?? {}) as Record<string, unknown>;
  const responseId = typeof record.responseId === "string" ? record.responseId.trim() : "";
  const feedbackType = record.feedbackType === "positive" || record.feedbackType === "negative" ? record.feedbackType : null;
  const reason = typeof record.reason === "string" && (REASONS as readonly string[]).includes(record.reason) ? record.reason : null;
  const deviceId = typeof record.deviceId === "string" && record.deviceId ? record.deviceId : null;

  if (!responseId || !feedbackType || !deviceId) {
    return NextResponse.json({ error: "Missing feedback details." }, { status: 400 });
  }

  const rateLimitKey = clientKeyFrom(request, deviceId);
  const rl = checkRateLimit(`feedback:${rateLimitKey}`, 100, 24 * 60 * 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Feedback limit reached for today." }, { status: 429 });
  }

  const entry: FeedbackRecord = {
    id: crypto.randomUUID(),
    responseId,
    feedbackType,
    reason,
    deviceId,
    createdAt: new Date().toISOString(),
  };

  await addFeedback(entry);
  return NextResponse.json({ ok: true });
}
