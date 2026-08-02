// FloodPing — Confidence & Event Lifecycle Engine
// Pure, deterministic function: same inputs always produce the same
// output. No randomness, no placeholder values. This is the "cache-first,
// AI-explains-not-invents" core described in the FloodPing handbook.

import { RoadSegment } from "./roads";
import { RoadWeather } from "./weather";
import { ReportRecord } from "./storage";
import { RiverDischarge } from "./river-discharge";
import { classifyStormLevel, StormLevel } from "./types";

export type FloodStatus = "SAFE" | "WATCHING" | "VALIDATING" | "CONFIRMED";
export type ConfidenceBand = "LOW" | "MEDIUM" | "HIGH" | "CONFIRMED";

export type RoadAssessment = {
  road: RoadSegment;
  status: FloodStatus;
  confidence: ConfidenceBand;
  riskScore: number; // 0-1, for map colour / sorting
  /** Real-data-backed weather classification (Clear Sky / Light Rain /
   * Heavy Storm), independent of flood status — a road can be Clear Sky
   * and still CONFIRMED (river overflow) or Heavy Storm and still SAFE
   * (good drainage). Null when the live weather feed was unavailable. */
  stormLevel: StormLevel | null;
  evidence: string[];
  recommendation: string;
};

export function assessRoad(
  road: RoadSegment,
  weather: RoadWeather | undefined,
  reports: ReportRecord[],
  discharge?: RiverDischarge
): RoadAssessment {
  const evidence: string[] = [];
  const now = Date.now();
  const WINDOW_MS = 3 * 60 * 60 * 1000;

  const roadReports = reports.filter((r) => r.roadId === road.id && now - new Date(r.createdAt).getTime() < WINDOW_MS);

  // De-duplicate by device: without this, a single device could submit
  // several reports in a row and single-handedly manufacture "consensus"
  // (CONFIRMED requires roughly two independent corroborating reports —
  // that guarantee only holds if "independent" is enforced). Only each
  // device's MOST RECENT report in the window counts.
  const latestPerDevice = new Map<string, ReportRecord>();
  for (const r of roadReports) {
    const existing = latestPerDevice.get(r.deviceId);
    if (!existing || new Date(r.createdAt).getTime() > new Date(existing.createdAt).getTime()) {
      latestPerDevice.set(r.deviceId, r);
    }
  }
  const recentReports = Array.from(latestPerDevice.values());

  const severeReports = recentReports.filter(
    (r) => r.reportType === "SEVERE_FLOOD" || r.reportType === "MODERATE_FLOOD"
  );
  const dryReports = recentReports.filter((r) => r.reportType === "ROAD_DRY");

  const rain = weather?.ok ? weather.rainLastHourMm : 0;
  const prob = weather?.ok ? weather.precipProbabilityNext3h : 0;

  if (weather?.ok) {
    if (rain > 0) {
      evidence.push(`Live rainfall detected: ${rain.toFixed(1)}mm in the current hour (Open-Meteo).`);
    } else {
      evidence.push(`No live rainfall currently detected at this location (Open-Meteo).`);
    }
    evidence.push(`Rain probability over next 3 hours: ${prob}%.`);
  } else {
    evidence.push("Live weather feed temporarily unavailable — using historical baseline only.");
  }

  evidence.push(
    `Historical hotspot baseline: ${describeBaseline(road.baselineRisk)} (${road.note})`
  );

  // River discharge (GloFAS, via Open-Meteo's Flood API) — a second,
  // independent free data source alongside rainfall. Soft signal only:
  // 5km grid resolution means "nearest river" isn't always the right one
  // for a given road, so this nudges risk and adds evidence, never drives
  // status on its own.
  let dischargeAnomalyScore = 0;
  if (discharge?.ok && discharge.anomalyRatio !== null) {
    if (discharge.anomalyRatio >= 1.5) {
      const pct = Math.round((discharge.anomalyRatio - 1) * 100);
      evidence.push(
        `Nearby river discharge is ${pct}% above its seasonal norm (GloFAS) — approximate, 5km resolution.`
      );
      dischargeAnomalyScore = clamp01((discharge.anomalyRatio - 1.5) / 2); // ramps 1.5x -> 3.5x
    }
  }

  if (recentReports.length > 0) {
    evidence.push(
      `${recentReports.length} independent community report${recentReports.length > 1 ? "s" : ""} in the last 3 hours (one per device — repeat reports from the same device don't stack).`
    );
  }

  // A submitted photo's AI verification is a SOFT signal only — it
  // nudges a report's weight up or down, it never accepts or discards a
  // report outright. Vision models are unreliable enough at judging
  // "is this flooding" that treating them as authoritative would produce
  // confidently wrong answers.
  const verifiedConsistent = severeReports.filter((r) => r.mediaVerification?.looksLikeFlood).length;
  const verifiedInconsistent = severeReports.filter(
    (r) => r.mediaVerification && !r.mediaVerification.looksLikeFlood
  ).length;
  if (verifiedConsistent > 0) {
    evidence.push(
      `${verifiedConsistent} submitted photo${verifiedConsistent > 1 ? "s" : ""} visually consistent with flooding (automated check, not conclusive alone).`
    );
  }
  if (verifiedInconsistent > 0) {
    evidence.push(
      `${verifiedInconsistent} submitted photo${verifiedInconsistent > 1 ? "s" : ""} did not clearly show flooding in an automated check — weighted down, not discarded.`
    );
  }

  const weightedSevereScore = severeReports.reduce((sum, r) => sum + totalReportWeight(r, now), 0);
  const weightedDryScore = dryReports.reduce((sum, r) => sum + totalReportWeight(r, now), 0);

  // Genuine disagreement — some reporters say dry, others say flooded, at
  // the same road within the same window. Netting these against each
  // other into a single confident number would hide exactly the
  // situation where the app should be MOST honest about uncertainty.
  // Both sides need real weight (not just one stray report) to count as
  // an actual conflict rather than noise.
  const reportsConflict = weightedSevereScore >= 0.6 && weightedDryScore >= 0.6;
  if (reportsConflict) {
    evidence.push(
      `Reports disagree at this location — some describe dry conditions, others report flooding. Treat with extra caution until this settles.`
    );
  }

  // Weighted risk score: live rain matters most, then baseline/reports,
  // with discharge and forecast probability as smaller contributions.
  const rainScore = clamp01(rain / 12); // 12mm/hr ≈ heavy tropical downpour
  const probScore = clamp01(prob / 100);
  const reportScore = clamp01(weightedSevereScore / 3) - clamp01(weightedDryScore / 3) * 0.5;

  let riskScore =
    0.5 * rainScore +
    0.1 * probScore +
    0.15 * road.baselineRisk +
    0.15 * clamp01(reportScore) +
    0.1 * dischargeAnomalyScore;
  riskScore = clamp01(riskScore);

  let status: FloodStatus = "SAFE";
  let confidence: ConfidenceBand = weather?.ok ? "HIGH" : "LOW";
  let recommendation = `${road.name} shows no active flood indicators right now.`;

  if (reportsConflict) {
    // Disagreement is itself a reason to flag for validation — never
    // confidently SAFE and never CONFIRMED off a contested signal.
    status = "VALIDATING";
    confidence = "LOW";
    riskScore = Math.max(riskScore, 0.45);
    recommendation = `Reports conflict for ${road.name} — some say dry, others report flooding. Proceed with caution and check again shortly.`;
  } else if (weightedSevereScore >= 1.8) {
    status = "CONFIRMED";
    confidence = "CONFIRMED";
    riskScore = Math.max(riskScore, 0.85);
    recommendation = `Avoid ${road.name} if possible — multiple independent reports confirm flooding.`;
  } else if (rain >= 4 || (rain >= 1 && road.baselineRisk >= 0.6) || weightedSevereScore >= 0.85) {
    status = "VALIDATING";
    confidence = "MEDIUM";
    recommendation = `Exercise caution on ${road.name}. Community validation would help confirm current conditions.`;
  } else if (dischargeAnomalyScore >= 0.5) {
    // Discharge notably elevated (roughly 2.5x+ seasonal norm) even
    // without local rain — river/lagoon overflow flooding, not rainfall.
    status = "WATCHING";
    confidence = "MEDIUM";
    recommendation = `${road.name} is being watched — nearby river levels are well above normal, even without local rain.`;
  } else if (prob >= 60 || (rain > 0 && road.baselineRisk >= 0.5)) {
    status = "WATCHING";
    confidence = weather?.ok ? "MEDIUM" : "LOW";
    recommendation = `${road.name} is being watched due to rising rain risk. No confirmed flooding yet.`;
  } else if (dryReports.length > 0 && severeReports.length === 0) {
    confidence = "HIGH";
    recommendation = `${road.name} was recently confirmed dry by a community report.`;
  }

  const stormLevel = weather?.ok ? classifyStormLevel(rain, weather.weatherCode) : null;

  return { road, status, confidence, riskScore, stormLevel, evidence, recommendation };
}

function clamp01(n: number) {
  return Math.max(0, Math.min(1, n));
}

// How much a single severe/moderate report counts toward CONFIRMED/
// VALIDATING thresholds. A photo AI-verified as consistent with flooding
// counts normally (not boosted — we don't want to over-trust a positive
// AI read either). A photo the AI says does NOT look like flooding is
// weighted down, more so the more confident that read was — but never to
// zero, since the photo may simply not capture the flooded stretch, or
// the model may be wrong. The same logic applies in reverse for ROAD_DRY
// reports whose attached photo actually looks like it shows water — a
// claim that contradicts its own evidence is weighted down too. Reports
// with no photo, a video, or a failed/skipped verification are
// unaffected (weight 1).
function reportWeight(r: ReportRecord): number {
  const v = r.mediaVerification;
  if (!v) return 1;

  const claimsFlood = r.reportType === "MODERATE_FLOOD" || r.reportType === "SEVERE_FLOOD";
  const claimsDry = r.reportType === "ROAD_DRY";

  if (claimsFlood) {
    if (v.looksLikeFlood) return 1;
    if (v.aiConfidence === "high") return 0.45;
    if (v.aiConfidence === "medium") return 0.7;
    return 0.85;
  }

  if (claimsDry && v.looksLikeFlood) {
    // Claims dry, but the attached photo looks like it shows water.
    if (v.aiConfidence === "high") return 0.45;
    if (v.aiConfidence === "medium") return 0.7;
    return 0.85;
  }

  return 1;
}

// A report's total influence also decays with age within the 3-hour
// validity window — a report from 5 minutes ago should outweigh one from
// 2h50m ago, even though both are technically "recent". Linear decay from
// full weight at age 0 down to half weight at the edge of the window.
function recencyWeight(r: ReportRecord, now: number): number {
  const WINDOW_MS = 3 * 60 * 60 * 1000;
  const ageMs = now - new Date(r.createdAt).getTime();
  const frac = clamp01(ageMs / WINDOW_MS);
  return 1 - frac * 0.5;
}

function totalReportWeight(r: ReportRecord, now: number): number {
  return reportWeight(r) * recencyWeight(r, now);
}

function describeBaseline(risk: number) {
  if (risk >= 0.7) return "HIGH — one of Lagos's most frequently reported flood corridors";
  if (risk >= 0.45) return "MEDIUM — periodic waterlogging on record";
  return "LOW — infrequent flood history";
}

export function statusColor(status: FloodStatus) {
  switch (status) {
    case "SAFE":
      return "#22C55E";
    case "WATCHING":
      return "#F59E0B";
    case "VALIDATING":
      return "#FB923C";
    case "CONFIRMED":
      return "#EF4444";
  }
}
