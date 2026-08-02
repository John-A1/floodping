import { NextRequest, NextResponse } from "next/server";
import { LAGOS_ROADS, haversineKm } from "@/lib/roads";
import { assessRoad } from "@/lib/confidence";
import { getRoadWeatherSnapshot } from "@/lib/weather";
import { getRiverDischargeSnapshot } from "@/lib/river-discharge";
import { getReports } from "@/lib/storage";

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const latParam = searchParams.get("lat");
  const lonParam = searchParams.get("lon");
  const lat = latParam ? Number(latParam) : NaN;
  const lon = lonParam ? Number(lonParam) : NaN;
  const hasLocation = Number.isFinite(lat) && Number.isFinite(lon);
  const sortByDistance = searchParams.get("sort") === "distance" && hasLocation;

  const [weatherByRoad, dischargeByRoad, reports] = await Promise.all([
    getRoadWeatherSnapshot(),
    getRiverDischargeSnapshot(),
    getReports(),
  ]);

  let alerts = LAGOS_ROADS.map((road) => {
    const a = assessRoad(road, weatherByRoad[road.id], reports, dischargeByRoad[road.id]);
    const distanceKm = hasLocation ? haversineKm(lat, lon, road.lat, road.lng) : null;
    return {
      id: a.road.id,
      road: a.road.name,
      area: a.road.area,
      status: a.status,
      confidence: a.confidence,
      stormLevel: a.stormLevel,
      message: a.recommendation,
      riskScore: a.riskScore,
      distanceKm: distanceKm !== null ? Number(distanceKm.toFixed(1)) : null,
    };
  }).filter((a) => a.status !== "SAFE");

  alerts = sortByDistance
    ? alerts.sort((a, b) => (a.distanceKm ?? Infinity) - (b.distanceKm ?? Infinity))
    : alerts.sort((a, b) => b.riskScore - a.riskScore);

  return NextResponse.json({ alerts, generatedAt: new Date().toISOString() });
}
