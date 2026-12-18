import { Redis } from "@upstash/redis";

// Redis is optional. When the env vars are absent the client is null and
// all cache helpers in cache.ts silently no-op, so the app still works.
const { UPSTASH_REDIS_REST_URL, UPSTASH_REDIS_REST_TOKEN } = process.env;

const redis: Redis | null =
  UPSTASH_REDIS_REST_URL && UPSTASH_REDIS_REST_TOKEN
    ? new Redis({
        url: UPSTASH_REDIS_REST_URL,
        token: UPSTASH_REDIS_REST_TOKEN,
        cache: "no-store",
      })
    : null;

export default redis;
