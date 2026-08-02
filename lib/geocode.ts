// FloodPing — Location Resolver (OpenRouteService Geocoding)
//
// IMPORTANT: this file calls ONLY the ORS Geocoding (Pelias) endpoints —
// /geocode/search and /geocode/reverse — to turn a place name into
// coordinates (or a coordinate into a readable area name). It never calls
// ORS Directions/Isochrones. Per Amendment A001 the Route Planner is fully
// suspended: no path, distance, or travel time is ever requested here.

export type GeocodeResult = { label: string; lat: number; lng: number } | null;
export type ReverseGeocodeResult = { label: string; area: string | null } | null;

const SEARCH_URL = "https://api.openrouteservice.org/geocode/search";
const REVERSE_URL = "https://api.openrouteservice.org/geocode/reverse";

// Loose bounding box around Lagos State, used only to keep geocoding
// results relevant to the app's coverage area.
const LAGOS_BOUNDS = { minLon: 2.7, minLat: 6.35, maxLon: 4.3, maxLat: 6.7 };

export async function geocodeLagosPlace(query: string, focus?: { lat: number; lng: number } | null): Promise<GeocodeResult> {
  const key = process.env.ORS_API_KEY;
  const text = query.trim();
  if (!key || !text) return null;

  try {
    const url = new URL(SEARCH_URL);
    url.searchParams.set("api_key", key);
    url.searchParams.set("text", `${text}, Lagos, Nigeria`);
    url.searchParams.set("boundary.country", "NG");
    url.searchParams.set("boundary.rect.min_lon", String(LAGOS_BOUNDS.minLon));
    url.searchParams.set("boundary.rect.min_lat", String(LAGOS_BOUNDS.minLat));
    url.searchParams.set("boundary.rect.max_lon", String(LAGOS_BOUNDS.maxLon));
    url.searchParams.set("boundary.rect.max_lat", String(LAGOS_BOUNDS.maxLat));
    url.searchParams.set("size", "1");
    if (focus) {
      url.searchParams.set("focus.point.lat", String(focus.lat));
      url.searchParams.set("focus.point.lon", String(focus.lng));
    }

    const res = await fetch(url.toString(), { signal: AbortSignal.timeout(6000) });
    if (!res.ok) return null;
    const data = await res.json();
    const feature = data?.features?.[0];
    if (!feature?.geometry?.coordinates) return null;

    const [lng, lat] = feature.geometry.coordinates as [number, number];
    const label: string = feature.properties?.label ?? text;
    return { label, lat, lng };
  } catch {
    return null;
  }
}

export async function reverseGeocodeLagos(lat: number, lng: number): Promise<ReverseGeocodeResult> {
  const key = process.env.ORS_API_KEY;
  if (!key) return null;

  try {
    const url = new URL(REVERSE_URL);
    url.searchParams.set("api_key", key);
    url.searchParams.set("point.lon", String(lng));
    url.searchParams.set("point.lat", String(lat));
    url.searchParams.set("size", "1");
    url.searchParams.set("boundary.country", "NG");

    const res = await fetch(url.toString(), { signal: AbortSignal.timeout(6000) });
    if (!res.ok) return null;
    const data = await res.json();
    const feature = data?.features?.[0];
    if (!feature) return null;

    const props = feature.properties ?? {};
    const area: string | null = props.neighbourhood || props.locality || props.borough || null;
    const label: string = props.label ?? `${lat.toFixed(3)}, ${lng.toFixed(3)}`;
    return { label, area };
  } catch {
    return null;
  }
}
