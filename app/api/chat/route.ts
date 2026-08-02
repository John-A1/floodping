import { NextRequest, NextResponse } from "next/server";
import { LAGOS_ROADS, findRoadByQuery, findAllRoadMatches, nearestRoad, haversineKm, type RoadSegment } from "@/lib/roads";
import { assessRoad, type RoadAssessment } from "@/lib/confidence";
import { getRoadWeatherSnapshot } from "@/lib/weather";
import { getRiverDischargeSnapshot } from "@/lib/river-discharge";
import { getReports } from "@/lib/storage";
import { classifyQuery, explainAssessment, summarizeAlerts } from "@/lib/groq";
import { geocodeLagosPlace } from "@/lib/geocode";
import { checkRateLimit, clientKeyFrom } from "@/lib/rate-limit";
import { STORM_LABEL } from "@/lib/types";

// Amendment A001: floodping's Route Planner is suspended for MVP. This
// route never computes or returns a path, ETA, or alternative road. If a
// question is clearly asking HOW to travel somewhere, it gets the exact
// canonical redirection the handbook specifies — plus flood status for
// whatever destination(s) were mentioned, which is still in scope.
//
// Covers common phrasings including "reach" (not just "get") — e.g. "how
// can I reach Lekki or Maryland" is route intent even though it doesn't
// use the word "get". A plain "Can I reach Lekki?" (no "how") is NOT
// route intent — it's read as a destination-status question, since it's
// asking whether the destination itself is affected, not for directions.
const ROUTE_KEYWORDS =
  /\b(route|routes|how (do|can|would) (i|you) (get|reach|arrive)|how to (get|reach)|which way|directions?|navigate|safest way|alternate road|alternative road|avoid.*road|best way to|fastest way to)\b/i;

// Cheap, deterministic pre-classification for the most common phrasings of
// each intent — matches the "cache-first" philosophy (don't spend an AI
// call on something a regex reliably handles) and keeps these working
// even when Groq is unreachable or rate-limited. The AI classifier is
// reserved for the harder job of extracting a specific place name from an
// otherwise-unmatched destination question.
const GENERAL_KEYWORDS =
  /^\s*(hi|hello|hey|yo|sup|good (morning|afternoon|evening))\b|what can you do|who (are|r) you|how does (this|floodping) work|what is floodping/i;
const REPORT_KEYWORDS = /\breport\b|\bi (saw|see|spotted|witnessed)\b|submit.*(flood|report)|want to report/i;
const ALERT_KEYWORDS =
  /\b(near me|nearby|around me)\b|\bany floods?\b|what'?s flooding|floods? (today|right now|currently)|current(ly)? flood|active flood/i;

const MAX_QUERY_LENGTH = 300;
const GEOCODE_COVERAGE_KM = 6;
const NEARBY_ALERT_KM = 8;

function buildRoadLine(destinationLabel: string, a: RoadAssessment): string {
  const stormNote = a.stormLevel ? ` Sky: ${STORM_LABEL[a.stormLevel]}.` : "";
  return `${destinationLabel}: ${a.status}.${stormNote} ${a.recommendation} Confidence: ${a.confidence}.`;
}

export async function POST(request: NextRequest) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const record = (body ?? {}) as Record<string, unknown>;
  const query = typeof record.query === "string" ? record.query.trim() : "";
  const deviceId = typeof record.deviceId === "string" && record.deviceId ? record.deviceId : null;
  const userLat = typeof record.lat === "number" && Number.isFinite(record.lat) ? record.lat : null;
  const userLon = typeof record.lon === "number" && Number.isFinite(record.lon) ? record.lon : null;

  if (!query) {
    return NextResponse.json({ error: "Ask about a location or road in Lagos." }, { status: 400 });
  }
  if (query.length > MAX_QUERY_LENGTH) {
    return NextResponse.json({ error: "That question is too long — try something shorter." }, { status: 400 });
  }

  const rateLimitKey = clientKeyFrom(request, deviceId);
  const rl = checkRateLimit(`chat:${rateLimitKey}`, 30, 60 * 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "You've reached the hourly limit for questions. Please try again later." },
      { status: 429 }
    );
  }

  const responseId = crypto.randomUUID();
  let routeIntentDetected = ROUTE_KEYWORDS.test(query);

  // --- 1) Cache-first: try to resolve directly-named road(s) before any
  //        AI call. Handles single AND multi-location questions like
  //        "Is Agege or Oshodi flooded?" for free. ---
  const directMatches = findAllRoadMatches(query, 4);

  let resolvedRoads: { label: string; road: RoadSegment }[] = directMatches.map((r) => ({ label: r.name, road: r }));
  let outOfCoverage = false;
  let intent: "ROAD_STATUS_QUERY" | "ALERT_QUERY" | "REPORT_QUERY" | "GENERAL" = "ROAD_STATUS_QUERY";

  if (resolvedRoads.length === 0) {
    // --- 2) Cheap deterministic pre-check for common non-location intents
    //        (works even if Groq is unreachable/rate-limited). ---
    if (REPORT_KEYWORDS.test(query)) {
      intent = "REPORT_QUERY";
    } else if (GENERAL_KEYWORDS.test(query)) {
      intent = "GENERAL";
    } else if (ALERT_KEYWORDS.test(query)) {
      intent = "ALERT_QUERY";
    } else {
      // --- 3) Ask the AI layer what's being asked and which place (if
      //        any) it concerns. It never decides flood status. ---
      const classification = await classifyQuery(query, LAGOS_ROADS.map((r) => r.name));
      routeIntentDetected = routeIntentDetected || classification.isRouteRequest;
      intent = classification.intent;

      if (intent === "ROAD_STATUS_QUERY") {
        const candidateText = classification.location ?? query;
        const reMatch = findRoadByQuery(candidateText);
        if (reMatch) {
          resolvedRoads = [{ label: reMatch.name, road: reMatch }];
        } else {
          // --- Resolve an arbitrary Lagos place name to coordinates.
          //     Geocoding only — never routing (Amendment A001). ---
          const geo = await geocodeLagosPlace(
            candidateText,
            userLat !== null && userLon !== null ? { lat: userLat, lng: userLon } : null
          );
          if (geo) {
            const nearest = nearestRoad(geo.lat, geo.lng);
            if (nearest.distanceKm <= GEOCODE_COVERAGE_KM) {
              resolvedRoads = [{ label: geo.label, road: nearest.road }];
            } else {
              outOfCoverage = true;
            }
          }
        }
      }
    }
  }

  // --- GENERAL: greetings / "what can you do" — no location involved. ---
  if (intent === "GENERAL" && resolvedRoads.length === 0) {
    return NextResponse.json({
      responseId,
      query,
      answer:
        "floodping shows live flood status and sky conditions for major Lagos roads — ask about any road or area (\"Is Agege flooded?\"), " +
        "ask what's flooding nearby (\"Any floods near me?\"), check the map, or report flooding you're seeing.",
      destination: "floodping",
      destinationState: null,
      confidenceBand: null,
      stormLevel: null,
      evidenceSummary: [],
      recommendation: null,
      matchedHotspot: null,
    });
  }

  // --- REPORT_QUERY: guide them to the report flow. ---
  if (intent === "REPORT_QUERY" && resolvedRoads.length === 0) {
    return NextResponse.json({
      responseId,
      query,
      answer: "Tap Report in the bottom bar to submit what you're seeing — an optional photo or short video helps confirm conditions for everyone nearby.",
      destination: "Report flooding",
      destinationState: null,
      confidenceBand: null,
      stormLevel: null,
      evidenceSummary: [],
      recommendation: null,
      matchedHotspot: null,
      deepLink: "/report",
    });
  }

  // --- ALERT_QUERY: broad "floods near me" / "what's flooding today". ---
  if (intent === "ALERT_QUERY" && resolvedRoads.length === 0) {
    const weatherByRoad = await getRoadWeatherSnapshot();
    const dischargeByRoad = await getRiverDischargeSnapshot();
    const reports = await getReports();
    let assessments = LAGOS_ROADS.map((road) =>
      assessRoad(road, weatherByRoad[road.id], reports, dischargeByRoad[road.id])
    ).filter((a) => a.status !== "SAFE");

    if (userLat !== null && userLon !== null) {
      const nearby = assessments.filter((a) => haversineKm(userLat, userLon, a.road.lat, a.road.lng) <= NEARBY_ALERT_KM);
      if (nearby.length > 0) assessments = nearby;
      assessments.sort(
        (a, b) => haversineKm(userLat, userLon, a.road.lat, a.road.lng) - haversineKm(userLat, userLon, b.road.lat, b.road.lng)
      );
    } else {
      assessments.sort((a, b) => b.riskScore - a.riskScore);
    }

    const top = assessments.slice(0, 5);

    if (top.length === 0) {
      return NextResponse.json({
        responseId,
        query,
        answer:
          userLat !== null
            ? "No active flood alerts near your location right now."
            : "No active flood alerts across monitored Lagos roads right now.",
        destination: "Lagos-wide",
        destinationState: "SAFE",
        confidenceBand: null,
        stormLevel: null,
        evidenceSummary: [],
        recommendation: null,
        matchedHotspot: null,
      });
    }

    const aiSummary = await summarizeAlerts({
      alerts: top.map((a) => ({ road: a.road.name, area: a.road.area, status: a.status })),
    });
    const fallbackSummary = top.map((a) => `${a.road.name}: ${a.status}.`).join(" ");

    return NextResponse.json({
      responseId,
      query,
      answer: aiSummary ?? fallbackSummary,
      destination: userLat !== null ? "Near you" : "Lagos-wide",
      destinationState: null,
      confidenceBand: null,
      stormLevel: null,
      evidenceSummary: top.map((a) => `${a.road.name} (${a.road.area}): ${a.status}${a.stormLevel ? ` — ${STORM_LABEL[a.stormLevel]}` : ""}`),
      recommendation: null,
      matchedHotspot: null,
    });
  }

  // --- No location resolved for a ROAD_STATUS_QUERY-style question. ---
  if (resolvedRoads.length === 0) {
    return NextResponse.json({
      responseId,
      query,
      answer: outOfCoverage
        ? `floodping currently monitors major Lagos roads and corridors — that location isn't close enough to a monitored road yet. Try asking about a nearby major road or junction instead.`
        : `floodping couldn't identify a specific Lagos location in "${query}". Try naming a road or area — for example, "Is Agege flooded?"`,
      destination: query,
      destinationState: null,
      confidenceBand: null,
      stormLevel: null,
      evidenceSummary: [],
      recommendation: null,
      matchedHotspot: null,
    });
  }

  // --- One or more roads resolved: compute deterministic evidence for
  //     each (cache-first weather snapshot + community reports). ---
  const weatherByRoad = await getRoadWeatherSnapshot();
  const dischargeByRoad = await getRiverDischargeSnapshot();
  const reports = await getReports();
  const assessed = resolvedRoads.map(({ label, road }) => ({
    label,
    road,
    assessment: assessRoad(road, weatherByRoad[road.id], reports, dischargeByRoad[road.id]),
  }));

  if (routeIntentDetected) {
    // Deterministic, AI-free redirection — guarantees floodping never
    // improvises a route even if asked directly.
    const lines = assessed.map(({ label, assessment }) => buildRoadLine(label, assessment));
    const answer =
      `floodping currently focuses on flood intelligence for locations and major roads in Lagos — route guidance is planned for a future release. ` +
      `Current flood information: ${lines.join(" ")}`;

    return NextResponse.json({
      responseId,
      query,
      answer,
      destination: assessed.map((a) => a.label).join(", "),
      destinationState: assessed.length === 1 ? assessed[0].assessment.status : null,
      confidenceBand: assessed.length === 1 ? assessed[0].assessment.confidence : null,
      stormLevel: assessed.length === 1 ? assessed[0].assessment.stormLevel : null,
      evidenceSummary: assessed.length === 1 ? assessed[0].assessment.evidence : assessed.map((a) => buildRoadLine(a.label, a.assessment)),
      recommendation: assessed.length === 1 ? assessed[0].assessment.recommendation : null,
      matchedHotspot: assessed.length === 1 ? assessed[0].road.id : null,
      routeRequestRedirected: true,
    });
  }

  if (assessed.length === 1) {
    const { label, road, assessment } = assessed[0];
    const aiAnswer = await explainAssessment({
      destination: label,
      status: assessment.status,
      confidence: assessment.confidence,
      stormLevel: assessment.stormLevel,
      evidence: assessment.evidence,
      recommendation: assessment.recommendation,
    });
    const answer = aiAnswer ?? buildRoadLine(label, assessment);

    return NextResponse.json({
      responseId,
      query,
      answer,
      destination: label,
      destinationState: assessment.status,
      confidenceBand: assessment.confidence,
      stormLevel: assessment.stormLevel,
      evidenceSummary: assessment.evidence,
      recommendation: assessment.recommendation,
      matchedHotspot: road.id,
    });
  }

  // Multiple directly-named roads — deterministic combined summary
  // (kept AI-free for reliability and speed with N>1 locations).
  const lines = assessed.map(({ label, assessment }) => buildRoadLine(label, assessment));
  return NextResponse.json({
    responseId,
    query,
    answer: lines.join(" "),
    destination: assessed.map((a) => a.label).join(", "),
    destinationState: null,
    confidenceBand: null,
    stormLevel: null,
    evidenceSummary: lines,
    recommendation: null,
    matchedHotspot: null,
  });
}
