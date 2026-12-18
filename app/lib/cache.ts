import redis from "./redis";

// TTL for feed cache entries.
export const FEED_CACHE_TTL = 300;
const CACHE_METRICS_ENABLED = process.env.CACHE_METRICS === "true";

// Redis key for the global feed version counter.
// Incrementing this key effectively invalidates all feed cache entries
// without needing a SCAN+DEL pattern.
const FEED_VERSION_KEY = "feed:version";

/**
 * Get the current feed version from Redis.
 * Returns 0 if Redis is unavailable.
 */
export async function getFeedVersion(): Promise<number> {
  if (!redis) return 0;
  const v = await redis.get<number>(FEED_VERSION_KEY);
  return v ?? 0;
}

/**
 * Increment the feed version, invalidating all cached feed responses.
 * Called on listing create, update, or soft-delete.
 */
export async function invalidateFeedCache(): Promise<void> {
  if (!redis) return;
  await redis.incr(FEED_VERSION_KEY);
}

/**
 * Build a stable, sorted cache key from the feed search params.
 * The version is included so stale keys are never served after a mutation.
 *
 * Example: "feed:v3:category=PG&minPrice=5000&page=1"
 */
export function buildFeedCacheKey(
  params: Record<string, string | undefined>,
  version: number
): string {
  const parts = Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== "")
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${v}`);

  return `feed:v${version}:${parts.join("&") || "all"}`;
}

/**
 * Get a cached value. Returns null on miss, Redis error, or when Redis is unavailable.
 */
export async function cacheGet<T>(key: string): Promise<T | null> {
  if (!redis) return null;
  const startedAt = CACHE_METRICS_ENABLED ? performance.now() : 0;

  try {
    const value = await redis.get<T>(key);
    if (CACHE_METRICS_ENABLED) {
      console.info("[cache] GET", {
        hit: value !== null,
        latencyMs: Number((performance.now() - startedAt).toFixed(2)),
      });
    }
    return value;
  } catch (err) {
    console.error("[cache] GET error:", err);
    return null;
  }
}

/**
 * Set a value in cache with TTL. No-ops when Redis is unavailable.
 */
export async function cacheSet(
  key: string,
  value: unknown,
  ttlSeconds = FEED_CACHE_TTL
): Promise<void> {
  if (!redis) return;
  const startedAt = CACHE_METRICS_ENABLED ? performance.now() : 0;

  try {
    await redis.set(key, value, { ex: ttlSeconds });
    if (CACHE_METRICS_ENABLED) {
      console.info("[cache] SET", {
        latencyMs: Number((performance.now() - startedAt).toFixed(2)),
        ttlSeconds,
      });
    }
  } catch (err) {
    console.error("[cache] SET error:", err);
  }
}
