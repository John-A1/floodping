// FloodPing — Road Segment registry
// Coordinates are approximate corridor midpoints (from general geocoding
// knowledge, not survey-grade GPS — refine with real GIS data before
// production use). `baselineRisk` is FloodPing's own historical-frequency
// baseline (0–1); it is NOT an official NIHSA/NiMet figure. It only shifts
// the live status toward WATCHING before rain confirms it — the actual
// status is always driven by live rainfall + community validation.
//
// This list is grounded in the ACTUAL 2026 Lagos rainy season, not a
// generic textbook example set:
//   - NIHSA's 2026 Annual Flood Outlook placed Lagos among 33 high-risk
//     states, citing flash flooding, riverine flooding, and coastal tidal
//     surge as the three main threats.
//   - NEMA Lagos (June 2026) named Badagry and Epe as high-rainfall risk
//     zones, Alimosho/Ikeja/Surulere as flash-flood-prone, and
//     Ikorodu/Isheri as vulnerable to Oyan Dam water releases.
//   - Real flooding events reported by multiple Lagos outlets across
//     June-July 2026 repeatedly named the same corridors below — Agege,
//     Oshodi, Gbagada, Oworonshoki, Ikorodu Road (Ojota-Maryland bridge),
//     Iyana Ipaja/Egbeda-Akowonjo, FESTAC/Amuwo-Odofin, Mushin, and — as
//     recently as this week — Ikoyi (Bourdillon Road), Lekki, and Victoria
//     Island during a lagoon-level "tidal lock" event.
// Update this list as new seasons and reports come in; live rainfall and
// community reports still drive the actual status, this only sets the
// starting baseline.

export type RoadSegment = {
  id: string;
  name: string;
  area: string;
  lat: number;
  lng: number;
  baselineRisk: number; // 0–1 historical recurrence baseline
  note: string;
};

export const LAGOS_ROADS: RoadSegment[] = [
  {
    id: "agege-motor-road",
    name: "Agege Motor Road (Pen Cinema)",
    area: "Agege",
    lat: 6.6154,
    lng: 3.3199,
    baselineRisk: 0.8,
    note: "One of Lagos's most frequently reported flood/under-bridge chokepoints, named again in June-July 2026 downpours.",
  },
  {
    id: "oshodi",
    name: "Oshodi (Lagos–Oshodi Expressway / bus stop)",
    area: "Oshodi",
    lat: 6.5550,
    lng: 3.3481,
    baselineRisk: 0.68,
    note: "Major transit hub; expressway and under-bridge sections repeatedly reported flooded in 2026.",
  },
  {
    id: "gbagada-expressway",
    name: "Gbagada Expressway",
    area: "Gbagada",
    lat: 6.5540,
    lng: 3.3890,
    baselineRisk: 0.62,
    note: "Low-lying stretch feeding Oworonshoki; repeatedly flooded during 2026 downpours, slowing commercial activity.",
  },
  {
    id: "oworonshoki",
    name: "Oworonshoki Interchange",
    area: "Oworonshoki",
    lat: 6.5326,
    lng: 3.3888,
    baselineRisk: 0.65,
    note: "Low-lying interchange feeding the Third Mainland Bridge; among the worst-hit spots in the July 2026 downpours.",
  },
  {
    id: "ikorodu-road-ojota-maryland",
    name: "Ikorodu Road (Ojota–Maryland Bridge)",
    area: "Ojota / Maryland",
    lat: 6.5760,
    lng: 3.3715,
    baselineRisk: 0.62,
    note: "The Ojota–Maryland bridge span was reported submerged and impassable during the July 2026 storms.",
  },
  {
    id: "apapa-oshodi-expressway",
    name: "Apapa–Oshodi Expressway (Mile 2)",
    area: "Mile 2",
    lat: 6.4581,
    lng: 3.3186,
    baselineRisk: 0.72,
    note: "Recurring flood point during heavy rain due to poor drainage near the port corridor.",
  },
  {
    id: "iyana-ipaja",
    name: "Iyana Ipaja",
    area: "Ipaja",
    lat: 6.6096,
    lng: 3.2825,
    baselineRisk: 0.58,
    note: "Busy junction in Alimosho LGA, a NEMA-flagged flash-flood zone; recurring waterlogging in heavy rain.",
  },
  {
    id: "egbeda-akowonjo",
    name: "Akowonjo Road (Egbeda)",
    area: "Egbeda",
    lat: 6.5950,
    lng: 3.2960,
    baselineRisk: 0.55,
    note: "Egbeda–Akowonjo axis flooded in the same Alimosho-area storms that hit nearby Iyana Ipaja.",
  },
  {
    id: "mushin-idi-oro",
    name: "Mushin (Fashoro Street / Idi-Oro)",
    area: "Mushin",
    lat: 6.5330,
    lng: 3.3540,
    baselineRisk: 0.55,
    note: "Dense low-lying mainland district; Fashoro Street and Idi-Oro flooded in the June 2026 downpour.",
  },
  {
    id: "festac-amuwo-odofin",
    name: "FESTAC Town",
    area: "Amuwo-Odofin",
    lat: 6.4650,
    lng: 3.2830,
    baselineRisk: 0.55,
    note: "Reclaimed low-lying estate; inner streets submerged in the July 2026 downpour, disrupting the whole district.",
  },
  {
    id: "ago-palace-way",
    name: "Ago Palace Way",
    area: "Isolo",
    lat: 6.4870,
    lng: 3.3230,
    baselineRisk: 0.5,
    note: "Busy commercial corridor named alongside Amuwo-Odofin in 2026 flood reporting.",
  },
  {
    id: "airport-road-oshodi",
    name: "Airport Road (Oshodi–MMIA)",
    area: "Ikeja / Airport",
    lat: 6.5750,
    lng: 3.3210,
    baselineRisk: 0.5,
    note: "Flooding here has previously disrupted access to Murtala Muhammed International Airport's terminals.",
  },
  {
    id: "costain",
    name: "Costain Interchange",
    area: "Costain",
    lat: 6.4661,
    lng: 3.3691,
    baselineRisk: 0.55,
    note: "Interchange linking the mainland expressways; commuters reported wading through knee-deep water here in July 2026.",
  },
  {
    id: "lekki-epe-expressway",
    name: "Lekki–Epe Expressway (Chevron–Ajah)",
    area: "Lekki",
    lat: 6.4478,
    lng: 3.5560,
    baselineRisk: 0.5,
    note: "Fast-growing reclaimed-land corridor; NIHSA/NiMet have flagged a recurring high-tide \"tidal lock\" effect here in 2026.",
  },
  {
    id: "admiralty-way",
    name: "Admiralty Way",
    area: "Lekki Phase 1",
    lat: 6.4406,
    lng: 3.4711,
    baselineRisk: 0.42,
    note: "Estate-adjacent corridor with periodic waterlogging after storms; part of the wider Lekki tidal-lock pattern.",
  },
  {
    id: "ozumba-mbadiwe",
    name: "Ozumba Mbadiwe",
    area: "Victoria Island",
    lat: 6.4380,
    lng: 3.4092,
    baselineRisk: 0.5,
    note: "Low-lying waterfront corridor; Victoria Island flooded again in July 2026 as lagoon levels rose during heavy rain.",
  },
  {
    id: "bourdillon-ikoyi",
    name: "Bourdillon Road",
    area: "Ikoyi",
    lat: 6.4478,
    lng: 3.4325,
    baselineRisk: 0.48,
    note: "Widely filmed under floodwater in mid-July 2026; residents cite the lack of functioning drainage on this stretch.",
  },
  {
    id: "ahmadu-bello-way",
    name: "Ahmadu Bello Way",
    area: "Victoria Island",
    lat: 6.4270,
    lng: 3.4210,
    baselineRisk: 0.38,
    note: "Reclaimed-land road, generally resilient but affected by the same storm-surge/tidal pattern as nearby VI roads.",
  },
  {
    id: "third-mainland-bridge",
    name: "Third Mainland Bridge (Iwaya approach)",
    area: "Yaba / Iwaya",
    lat: 6.4989,
    lng: 3.3866,
    baselineRisk: 0.35,
    note: "Bridge deck rarely floods; the Iwaya/Makoko approach roads do.",
  },
  {
    id: "yaba-herbert-macaulay",
    name: "Herbert Macaulay Way",
    area: "Yaba",
    lat: 6.5100,
    lng: 3.3790,
    baselineRisk: 0.42,
    note: "Low-lying stretch near the railway corridor; flooded again alongside nearby Iwaya in 2026.",
  },
  {
    id: "berger",
    name: "Berger (Lagos–Ibadan Expressway)",
    area: "Berger",
    lat: 6.6390,
    lng: 3.3601,
    baselineRisk: 0.4,
    note: "Expressway approach with occasional flooding near the toll gate.",
  },
  {
    id: "okokomaiko-ojo",
    name: "Okokomaiko–Ojo Road",
    area: "Ojo",
    lat: 6.4640,
    lng: 3.1780,
    baselineRisk: 0.5,
    note: "Western Lagos axis; Isashi/Okokomaiko/Ojo were submerged after prolonged rain in mid-2026, cutting off some streets entirely.",
  },
];

export function findRoadByQuery(query: string): RoadSegment | null {
  const q = query.toLowerCase();
  let best: RoadSegment | null = null;
  let bestScore = 0;
  for (const road of LAGOS_ROADS) {
    const haystacks = [road.name, road.area, road.id.replace(/-/g, " ")];
    for (const h of haystacks) {
      const hl = h.toLowerCase();
      if (q.includes(hl) || hl.includes(q)) {
        const score = hl.length;
        if (score > bestScore) {
          bestScore = score;
          best = road;
        }
      }
    }
  }
  return best;
}

/** Finds every distinct monitored road directly named in a query, for
 * multi-location questions like "Is Agege or Oshodi flooded?". Requires a
 * reasonably specific (4+ char) substring match to avoid noise. */
export function findAllRoadMatches(query: string, maxResults = 4): RoadSegment[] {
  const q = query.toLowerCase();
  const matched = new Map<string, RoadSegment>();
  for (const road of LAGOS_ROADS) {
    const haystacks = [road.name, road.area, road.id.replace(/-/g, " ")];
    let hit = false;
    for (const h of haystacks) {
      const hl = h.toLowerCase();
      // Whole-string containment either direction — handles both a short
      // area matching inside a longer query, and an AI-extracted phrase
      // matching inside a longer road name.
      if (hl.length >= 4 && (q.includes(hl) || hl.includes(q))) {
        hit = true;
        break;
      }
      // Token-level containment: split the haystack into individual
      // words/segments (on spaces, slashes, hyphens, parens) and check
      // whether the query contains any specific-enough one. Needed for
      // compound areas like "Ojota / Maryland", where a query mentioning
      // only "Maryland" wouldn't contain the full "ojota / maryland"
      // string.
      const tokens = hl.split(/[^a-z0-9]+/).filter((t) => t.length >= 4);
      if (tokens.some((t) => q.includes(t))) {
        hit = true;
        break;
      }
    }
    if (hit) matched.set(road.id, road);
    if (matched.size >= maxResults) break;
  }
  return Array.from(matched.values());
}

export function haversineKm(aLat: number, aLng: number, bLat: number, bLng: number) {
  const R = 6371;
  const dLat = ((bLat - aLat) * Math.PI) / 180;
  const dLng = ((bLng - aLng) * Math.PI) / 180;
  const lat1 = (aLat * Math.PI) / 180;
  const lat2 = (bLat * Math.PI) / 180;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export function nearestRoad(lat: number, lng: number): { road: RoadSegment; distanceKm: number } {
  let best = LAGOS_ROADS[0];
  let bestDist = Infinity;
  for (const road of LAGOS_ROADS) {
    const d = haversineKm(lat, lng, road.lat, road.lng);
    if (d < bestDist) {
      bestDist = d;
      best = road;
    }
  }
  return { road: best, distanceKm: bestDist };
}
