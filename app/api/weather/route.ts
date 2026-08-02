import { NextRequest, NextResponse } from "next/server";
import { fetchDetailedWeatherForPoint } from "@/lib/weather";
import { getRiverDischargeSnapshot } from "@/lib/river-discharge";
import { nearestRoad } from "@/lib/roads";
import { assessRoad } from "@/lib/confidence";
import { getReports } from "@/lib/storage";
import { reverseGeocodeLagos } from "@/lib/geocode";

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const latParam = searchParams.get("lat");
  const lonParam = searchParams.get("lon");
  const lat = latParam ? Number(latParam) : NaN;
  const lon = lonParam ? Number(lonParam) : NaN;

  if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
    return NextResponse.json({ error: "Valid lat and lon query parameters are required." }, { status: 400 });
  }

  const [weather, area, dischargeByRoad] = await Promise.all([
    fetchDetailedWeatherForPoint(lat, lon),
    reverseGeocodeLagos(lat, lon),
    getRiverDischargeSnapshot(),
  ]);

  const { road, distanceKm } = nearestRoad(lat, lon);
  const reports = await getReports();
  const assessment = assessRoad(road, { ...weather, roadId: road.id }, reports, dischargeByRoad[road.id]);

  return NextResponse.json({
    weather,
    area: area?.area ?? area?.label ?? null,
    nearestHotspot: { ...assessment, distanceKm },
  });
}
