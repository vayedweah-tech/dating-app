/**
 * Shared Redis client (ioredis).
 *
 * When REDIS_URL is missing the app falls back to in-memory state so local
 * dev works without Redis — a warning is logged once. All Redis-backed
 * helpers (presence, swipe counts, cooldowns) must handle a null client.
 *
 * Uses relative imports so it also loads in the standalone socket-server.
 */
import Redis from "ioredis";

let client: Redis | null | undefined;
let warned = false;

export function redisConfigured(): boolean {
  return Boolean(process.env.REDIS_URL);
}

export function getRedis(): Redis | null {
  if (client !== undefined) return client;

  const url = process.env.REDIS_URL;
  if (!url) {
    if (!warned) {
      console.warn(
        "[Redis] REDIS_URL not set — using in-memory fallback (single-instance only)."
      );
      warned = true;
    }
    client = null;
    return client;
  }

  client = new Redis(url, {
    maxRetriesPerRequest: 2,
    enableOfflineQueue: true,
  });
  client.on("error", (err) => {
    console.warn("[Redis] Connection error:", err.message);
  });
  return client;
}

/** Fresh connection for Socket.io adapter pub/sub (cannot share the main client). */
export function createRedisClient(): Redis | null {
  const url = process.env.REDIS_URL;
  if (!url) return null;
  const c = new Redis(url, { maxRetriesPerRequest: 2 });
  c.on("error", (err) => console.warn("[Redis] Connection error:", err.message));
  return c;
}

/** Seconds until the next midnight UTC (used for daily-counter TTLs). */
export function secondsUntilMidnightUtc(): number {
  const now = new Date();
  const midnight = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate() + 1
  );
  return Math.max(1, Math.ceil((midnight - now.getTime()) / 1000));
}

/** Today's date as YYYY-MM-DD in UTC (used in daily-counter keys). */
export function utcDateKey(): string {
  return new Date().toISOString().slice(0, 10);
}
