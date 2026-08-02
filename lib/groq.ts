// FloodPing — AI Intelligence Layer (Groq)
//
// Per the handbook: "AI is an Intelligence Layer... AI must never become a
// database, cache, routing engine, or prediction engine." Everything here
// does exactly one of three things:
//   1. classifyQuery       — figure out WHAT a user is asking for and WHICH
//      Lagos place it concerns (never decides flood status).
//   2. explainAssessment    — turn FloodPing's own deterministic evidence
//      (already computed by lib/confidence.ts) into a short explanation.
//   3. verifyFloodPhoto     — a SOFT, transparent signal on whether a
//      submitted photo looks consistent with flooding. It is never a gate:
//      reports are stored and count toward confidence regardless of what
//      this returns, and its verdict is always surfaced as evidence text
//      rather than hidden. Vision models misclassify non-flood water,
//      reflections, and low-light photos often enough that treating them
//      as authoritative would produce confidently wrong answers — exactly
//      the failure mode this product exists to avoid.
//
// MODEL SELECTION: Groq's free/preview model lineup changes on short
// notice (see console.groq.com/docs/deprecations). All three model IDs are
// env-overridable so a future deprecation doesn't require a code change —
// only an env var update. Defaults reflect Groq's current (mid-2026)
// recommended replacements for the now-deprecated Llama 3.x chat models:
// openai/gpt-oss-20b / openai/gpt-oss-120b for text, and the multimodal
// qwen/qwen3.6-27b preview model for vision.
//
// If GROQ_API_KEY is missing or any call fails, everything here returns
// null/neutral and callers fall back to deterministic template text or
// simply skip verification. FloodPing must keep working with the AI layer
// fully switched off.

const GROQ_URL = "https://api.groq.com/openai/v1/chat/completions";

const CLASSIFY_MODEL = process.env.GROQ_CLASSIFY_MODEL || "openai/gpt-oss-20b";
const EXPLAIN_MODEL = process.env.GROQ_EXPLAIN_MODEL || "openai/gpt-oss-120b";
const VISION_MODEL = process.env.GROQ_VISION_MODEL || "qwen/qwen3.6-27b";

type GroqMessage =
  | { role: "system" | "user"; content: string }
  | { role: "user"; content: Array<{ type: "text"; text: string } | { type: "image_url"; image_url: { url: string } }> };

async function callGroq(
  model: string,
  messages: GroqMessage[],
  opts: { jsonMode?: boolean; maxTokens?: number; reasoningFormat?: "hidden" | "parsed"; timeoutMs?: number } = {}
): Promise<string | null> {
  const key = process.env.GROQ_API_KEY;
  if (!key) return null;

  try {
    const body: Record<string, unknown> = {
      model,
      messages,
      temperature: 0.2,
      max_tokens: opts.maxTokens ?? 300,
    };
    if (opts.jsonMode) body.response_format = { type: "json_object" };

    // GPT-OSS models don't support reasoning_format (they use
    // include_reasoning instead); Qwen3 models require reasoning_format
    // to be "hidden" or "parsed" when combined with JSON mode.
    if (model.startsWith("openai/gpt-oss")) {
      body.include_reasoning = false;
    } else if (opts.reasoningFormat) {
      body.reasoning_format = opts.reasoningFormat;
    }

    const res = await fetch(GROQ_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${key}`,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(opts.timeoutMs ?? 8000),
    });

    if (!res.ok) return null;
    const data = await res.json();
    const content = data?.choices?.[0]?.message?.content;
    return typeof content === "string" ? content : null;
  } catch {
    // Network failure, timeout, model deprecated/renamed, rate limit —
    // degrade silently. Callers all have non-AI fallbacks.
    return null;
  }
}

/** Extracts the first {...} JSON object from a string, tolerating stray
 * reasoning text or markdown fences some models still leak despite
 * hidden-reasoning settings. */
function extractJson<T>(raw: string): T | null {
  try {
    return JSON.parse(raw) as T;
  } catch {
    const match = raw.match(/\{[\s\S]*\}/);
    if (!match) return null;
    try {
      return JSON.parse(match[0]) as T;
    } catch {
      return null;
    }
  }
}

export type QueryIntent = "ROAD_STATUS_QUERY" | "ALERT_QUERY" | "REPORT_QUERY" | "GENERAL";

export type QueryClassification = {
  intent: QueryIntent;
  location: string | null;
  isRouteRequest: boolean;
};

/**
 * Classifies what a free-text question wants FloodPing to do, and which
 * Lagos place (if any) it concerns. Does NOT decide flood status. Falls
 * back to a neutral ROAD_STATUS_QUERY-with-no-location guess when Groq is
 * unavailable, so the caller's own deterministic matching still runs.
 */
export async function classifyQuery(query: string, knownRoadNames: string[]): Promise<QueryClassification> {
  const system =
    "You classify one short message sent to floodping, a Lagos, Nigeria flood-intelligence app. " +
    `Known monitored roads include: ${knownRoadNames.join(", ")}. ` +
    "Respond ONLY with compact JSON: " +
    '{"intent": "ROAD_STATUS_QUERY"|"ALERT_QUERY"|"REPORT_QUERY"|"GENERAL", "location": string|null, "isRouteRequest": boolean}. ' +
    'intent="ROAD_STATUS_QUERY" if they ask about a specific named road/area/destination. ' +
    'intent="ALERT_QUERY" if they ask broadly about flooding "near me", "right now", "today", or want a general list/summary rather than one place. ' +
    'intent="REPORT_QUERY" if they want to report or submit flooding they are seeing. ' +
    'intent="GENERAL" for greetings, small talk, or asking what the app can do. ' +
    '"location" is the specific road, junction, or area mentioned, in the words used by the person asking, or null. ' +
    '"isRouteRequest" is true only if they are asking HOW to travel, for directions, or for an alternative road — not merely whether a place is flooded. ' +
    "Do not answer the question. No text outside the JSON object.";

  const raw = await callGroq(
    CLASSIFY_MODEL,
    [
      { role: "system", content: system },
      { role: "user", content: query.slice(0, 300) },
    ],
    { jsonMode: true, maxTokens: 150 }
  );

  if (!raw) return { intent: "ROAD_STATUS_QUERY", location: null, isRouteRequest: false };

  const parsed = extractJson<{ intent?: string; location?: string | null; isRouteRequest?: boolean }>(raw);
  if (!parsed) return { intent: "ROAD_STATUS_QUERY", location: null, isRouteRequest: false };

  const validIntents: QueryIntent[] = ["ROAD_STATUS_QUERY", "ALERT_QUERY", "REPORT_QUERY", "GENERAL"];
  const intent = validIntents.includes(parsed.intent as QueryIntent) ? (parsed.intent as QueryIntent) : "ROAD_STATUS_QUERY";

  return {
    intent,
    location: typeof parsed.location === "string" && parsed.location.trim() ? parsed.location.trim() : null,
    isRouteRequest: Boolean(parsed.isRouteRequest),
  };
}

export type ExplainPayload = {
  destination: string;
  status: string;
  confidence: string;
  stormLevel: string | null;
  evidence: string[];
  recommendation: string;
};

/**
 * Turns already-computed evidence into a short natural-language answer.
 * The model receives no road-network graph and no routing data, so it
 * cannot propose a route even if asked to.
 */
export async function explainAssessment(payload: ExplainPayload): Promise<string | null> {
  const system =
    "You are floodping, a calm and precise flood-intelligence assistant for Lagos, Nigeria. " +
    "You explain evidence that has ALREADY been computed by floodping's rule engine — you never invent or override it. " +
    "Rules: " +
    "1) Use ONLY the evidence given below; never state a road is flooded, safe, or clear beyond what the evidence supports. " +
    "2) NEVER suggest alternative roads, detours, directions, or navigation of any kind — route planning is not part of this product. " +
    "3) Reflect uncertainty honestly when confidence is LOW or MEDIUM — do not sound more certain than the data. " +
    "4) Mention the current sky/rain condition (stormLevel: clear/light_rain/heavy_storm) naturally alongside the flood status — " +
    "they are different things (e.g. clear sky but still flooded from earlier rain, or heavy rain but still safe due to good drainage). " +
    "5) Keep it to 2-3 short sentences, plain language, no headers or bullet points.";

  const raw = await callGroq(
    EXPLAIN_MODEL,
    [
      { role: "system", content: system },
      { role: "user", content: JSON.stringify(payload) },
    ],
    { maxTokens: 220 }
  );

  return raw?.trim() || null;
}

export type AlertsSummaryPayload = {
  alerts: { road: string; area: string; status: string }[];
};

/** Summarizes several active alerts in one short paragraph for broad
 * "floods near me" / "what's flooding today" style questions. */
export async function summarizeAlerts(payload: AlertsSummaryPayload): Promise<string | null> {
  if (payload.alerts.length === 0) return null;
  const system =
    "You are floodping. Summarize this list of currently watched/flooded Lagos roads in 2-3 short sentences, " +
    "plain language, no headers or bullets, no routing/directions advice, no invented details beyond the list given.";
  const raw = await callGroq(
    EXPLAIN_MODEL,
    [
      { role: "system", content: system },
      { role: "user", content: JSON.stringify(payload) },
    ],
    { maxTokens: 180 }
  );
  return raw?.trim() || null;
}

export type PhotoVerification = {
  looksLikeFlood: boolean;
  aiConfidence: "low" | "medium" | "high";
  note: string;
};

/**
 * Soft-signal photo check via a vision-capable Groq model. NEVER used to
 * accept/reject a report — only to add a transparent, honestly-labeled
 * note to the evidence trail. `dataUri` must be a base64 data URI
 * (`data:image/...;base64,...`) since uploaded photos aren't publicly
 * hosted. Returns null on any failure — callers must treat that as "not
 * verified" and proceed normally, not as a negative signal.
 */
export async function verifyFloodPhoto(dataUri: string): Promise<PhotoVerification | null> {
  const key = process.env.GROQ_API_KEY;
  if (!key || !dataUri.startsWith("data:image/")) return null;

  const system =
    "You assist a Lagos flood-reporting app by describing user-submitted photos. " +
    "You are ONE soft signal among several data sources, not the final authority — a community team and live weather " +
    "data are also involved, so express genuine uncertainty rather than false confidence. " +
    "Respond ONLY with compact JSON: " +
    '{"looksLikeFlood": boolean, "aiConfidence": "low"|"medium"|"high", "note": string}. ' +
    '"looksLikeFlood" is true only if the photo clearly shows standing/flowing water covering a road, path, or ground level area. ' +
    '"note" is one short, plain-language sentence describing what is visible (max ~15 words). ' +
    "No text outside the JSON object.";

  const raw = await callGroq(
    VISION_MODEL,
    [
      {
        role: "user",
        content: [
          { type: "text", text: `${system}\n\nAnalyze this photo now.` },
          { type: "image_url", image_url: { url: dataUri } },
        ],
      },
    ],
    { jsonMode: true, maxTokens: 150, reasoningFormat: "hidden", timeoutMs: 10000 }
  );

  if (!raw) return null;
  const parsed = extractJson<{ looksLikeFlood?: boolean; aiConfidence?: string; note?: string }>(raw);
  if (!parsed || typeof parsed.looksLikeFlood !== "boolean") return null;

  const confidence: PhotoVerification["aiConfidence"] =
    parsed.aiConfidence === "high" || parsed.aiConfidence === "medium" ? parsed.aiConfidence : "low";

  return {
    looksLikeFlood: parsed.looksLikeFlood,
    aiConfidence: confidence,
    note: typeof parsed.note === "string" ? parsed.note.slice(0, 160) : "No description returned.",
  };
}
