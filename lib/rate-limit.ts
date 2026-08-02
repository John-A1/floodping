// FloodPing — Abuse Prevention (in-memory rate limiter)
//
// The handbook specifies rate limits per device: 30 chat requests/hour,
// 5 reports/hour, 100 feedback/day. This is a simple in-memory sliding
// window — correct and effective for a single server instance. It resets
// on restart and does not share state across multiple instances; move to
// Redis (Upstash) if you deploy more than one instance.

type Bucket = { count: number; resetAt: number };

const buckets = new Map<string, Bucket>();

// Periodically forget old buckets so this map can't grow unbounded.
setInterval(() => {
  const now = Date.now();
  for (const [key, bucket] of buckets) {
    if (bucket.resetAt <= now) buckets.delete(key);
  }
}, 10 * 60 * 1000).unref?.();

export type RateLimitResult = { allowed: boolean; remaining: number; resetAt: number };

export function checkRateLimit(key: string, max: number, windowMs: number): RateLimitResult {
  const now = Date.now();
  const existing = buckets.get(key);

  if (!existing || existing.resetAt <= now) {
    const resetAt = now + windowMs;
    buckets.set(key, { count: 1, resetAt });
    return { allowed: true, remaining: max - 1, resetAt };
  }

  if (existing.count >= max) {
    return { allowed: false, remaining: 0, resetAt: existing.resetAt };
  }

  existing.count += 1;
  return { allowed: true, remaining: max - existing.count, resetAt: existing.resetAt };
}

export function clientKeyFrom(request: Request, deviceId: string | null): string {
  if (deviceId) return `device:${deviceId}`;
  const forwarded = request.headers.get("x-forwarded-for");
  return `ip:${forwarded?.split(",")[0]?.trim() ?? "unknown"}`;
}
