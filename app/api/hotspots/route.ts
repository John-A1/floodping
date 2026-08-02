import { NextResponse } from "next/server";
import { LAGOS_ROADS } from "@/lib/roads";
import { assessRoad } from "@/lib/confidence";
import { getRoadWeatherSnapshot } from "@/lib/weather";
import { getRiverDischargeSnapshot } from "@/lib/river-discharge";
import { getReports } from "@/lib/storage";

export async function GET() {
  const [weatherByRoad, dischargeByRoad, reports] = await Promise.all([
    getRoadWeatherSnapshot(),
    getRiverDischargeSnapshot(),
    getReports(),
  ]);

  const assessments = LAGOS_ROADS.map((road) =>
    assessRoad(road, weatherByRoad[road.id], reports, dischargeByRoad[road.id])
  ).sort((a, b) => b.riskScore - a.riskScore);

  return NextResponse.json({
    hotspots: assessments,
    generatedAt: new Date().toISOString(),
  });
}
