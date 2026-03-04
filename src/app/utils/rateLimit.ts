type Bucket = {
  count: number;
  resetAt: number;
};

const store: Map<string, Bucket> =
  (globalThis as { __rateLimitStore?: Map<string, Bucket> }).__rateLimitStore ??
  new Map<string, Bucket>();

if (!(globalThis as { __rateLimitStore?: Map<string, Bucket> }).__rateLimitStore) {
  (globalThis as { __rateLimitStore?: Map<string, Bucket> }).__rateLimitStore = store;
}

type RateResult = { allowed: boolean; remaining: number; retryAfterSec: number };

export function getClientIp(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) {
    return forwarded.split(",")[0].trim();
  }
  return (
    headers.get("x-real-ip") ??
    headers.get("cf-connecting-ip") ??
    "unknown"
  );
}

function checkRateLimitMemory(
  key: string,
  limit: number,
  windowMs: number
): RateResult {
  const now = Date.now();
  const existing = store.get(key);

  if (!existing || now >= existing.resetAt) {
    store.set(key, { count: 1, resetAt: now + windowMs });
    return {
      allowed: true,
      remaining: Math.max(0, limit - 1),
      retryAfterSec: Math.ceil(windowMs / 1000),
    };
  }

  if (existing.count >= limit) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterSec: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
    };
  }

  existing.count += 1;
  store.set(key, existing);
  return {
    allowed: true,
    remaining: Math.max(0, limit - existing.count),
    retryAfterSec: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
  };
}

async function checkRateLimitUpstash(
  key: string,
  limit: number,
  windowMs: number
): Promise<RateResult | null> {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) return null;

  const pipeline = [
    ["INCR", key],
    ["PTTL", key],
    ["PEXPIRE", key, windowMs, "NX"],
  ];
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 1500);

  try {
    const res = await fetch(`${url}/pipeline`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(pipeline),
      cache: "no-store",
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (!res.ok) return null;
    const payload = (await res.json()) as Array<{ result?: unknown }>;
    const count = Number(payload?.[0]?.result);
    const pttl = Number(payload?.[1]?.result);
    if (!Number.isFinite(count)) return null;

    const ttlMs = Number.isFinite(pttl) && pttl > 0 ? pttl : windowMs;
    if (count > limit) {
      return {
        allowed: false,
        remaining: 0,
        retryAfterSec: Math.max(1, Math.ceil(ttlMs / 1000)),
      };
    }

    return {
      allowed: true,
      remaining: Math.max(0, limit - count),
      retryAfterSec: Math.max(1, Math.ceil(ttlMs / 1000)),
    };
  } catch {
    clearTimeout(timer);
    return null;
  }
}

export async function checkRateLimit(
  key: string,
  limit: number,
  windowMs: number
): Promise<RateResult> {
  const distributed = await checkRateLimitUpstash(key, limit, windowMs);
  if (distributed) return distributed;
  return checkRateLimitMemory(key, limit, windowMs);
}
