import { Redis } from "@upstash/redis";
import { logger } from "./logger";

export interface RateLimitDecision {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetAtIso: string;
  retryAfterSeconds: number;
  backend: "upstash" | "memory";
}

interface MemoryBucket {
  count: number;
  windowEndMs: number;
}

const WINDOW_MS = 60_000;
const MAX_REQUESTS_PER_WINDOW = 60;
const MAX_MEMORY_KEYS = 2_000;

const memoryBuckets = new Map<string, MemoryBucket>();

function getUpstashClient(): Redis | null {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token || url.includes("example-redis.upstash.io")) {
    return null;
  }
  return new Redis({ url, token });
}

export async function checkApiRateLimit(
  clientKey: string,
  limit: number = MAX_REQUESTS_PER_WINDOW,
  windowMs: number = WINDOW_MS
): Promise<RateLimitDecision> {
  const now = Date.now();
  const redis = getUpstashClient();

  if (redis) {
    const windowId = Math.floor(now / windowMs);
    const redisKey = `clo:rl:${clientKey}:${windowId}`;
    const windowEndMs = (windowId + 1) * windowMs;
    const ttlSeconds = Math.max(1, Math.ceil((windowEndMs - now) / 1000));

    try {
      const count = await redis.incr(redisKey);
      if (count === 1) {
        await redis.expire(redisKey, ttlSeconds);
      }
      const allowed = count <= limit;
      return {
        allowed,
        limit,
        remaining: Math.max(0, limit - count),
        resetAtIso: new Date(windowEndMs).toISOString(),
        retryAfterSeconds: allowed ? 0 : ttlSeconds,
        backend: "upstash",
      };
    } catch (err) {
      logger.warn({ err }, "Upstash rate limit check failed, falling back to in-memory window");
    }
  }

  // Prune expired buckets once the map nears its cap
  if (memoryBuckets.size >= MAX_MEMORY_KEYS) {
    for (const [k, v] of memoryBuckets.entries()) {
      if (v.windowEndMs <= now) {
        memoryBuckets.delete(k);
      }
    }
  }

  const existing = memoryBuckets.get(clientKey);
  if (!existing || existing.windowEndMs <= now) {
    const windowEndMs = now + windowMs;
    memoryBuckets.set(clientKey, { count: 1, windowEndMs });
    return {
      allowed: true,
      limit,
      remaining: Math.max(0, limit - 1),
      resetAtIso: new Date(windowEndMs).toISOString(),
      retryAfterSeconds: 0,
      backend: "memory",
    };
  }

  existing.count += 1;
  const allowed = existing.count <= limit;
  const retryAfterSeconds = allowed
    ? 0
    : Math.max(1, Math.ceil((existing.windowEndMs - now) / 1000));

  return {
    allowed,
    limit,
    remaining: Math.max(0, limit - existing.count),
    resetAtIso: new Date(existing.windowEndMs).toISOString(),
    retryAfterSeconds,
    backend: "memory",
  };
}

export async function pingStorage(): Promise<{
  ok: boolean;
  backend: "upstash" | "memory";
  latencyMs: number;
}> {
  const start = Date.now();
  const redis = getUpstashClient();
  if (!redis) {
    return { ok: true, backend: "memory", latencyMs: 0 };
  }

  try {
    await redis.ping();
    return {
      ok: true,
      backend: "upstash",
      latencyMs: Date.now() - start,
    };
  } catch (err) {
    logger.error({ err }, "Upstash health ping failed");
    return {
      ok: false,
      backend: "upstash",
      latencyMs: Date.now() - start,
    };
  }
}

export function resetMemoryRateLimiter(): void {
  memoryBuckets.clear();
}
