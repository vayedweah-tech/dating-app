/**
 * Daily swipe counter.
 *
 * Redis mode: `swipe_count:<userId>:<YYYY-MM-DD>` (UTC date) incremented on
 * each swipe with a TTL expiring at midnight UTC — survives app restarts and
 * is shared across instances.
 *
 * Fallback (no REDIS_URL): counts Swipe rows in Postgres, which also
 * persists across restarts. Increment/decrement are no-ops in that mode.
 */
import { prisma } from "./prisma";
import { getRedis, secondsUntilMidnightUtc, utcDateKey } from "./redis";

function key(userId: string): string {
  return `swipe_count:${userId}:${utcDateKey()}`;
}

export async function getSwipeCountToday(userId: string): Promise<number> {
  const redis = getRedis();
  if (redis) {
    const value = await redis.get(key(userId));
    return value ? parseInt(value, 10) : 0;
  }

  const startOfDayUtc = new Date();
  startOfDayUtc.setUTCHours(0, 0, 0, 0);
  return prisma.swipe.count({
    where: { swiperId: userId, createdAt: { gte: startOfDayUtc } },
  });
}

export async function incrementSwipeCount(userId: string): Promise<void> {
  const redis = getRedis();
  if (!redis) return; // DB rows are the source of truth in fallback mode

  const k = key(userId);
  const count = await redis.incr(k);
  if (count === 1) {
    await redis.expire(k, secondsUntilMidnightUtc());
  }
}

export async function decrementSwipeCount(userId: string): Promise<void> {
  const redis = getRedis();
  if (!redis) return;

  const k = key(userId);
  const value = await redis.get(k);
  if (value && parseInt(value, 10) > 0) {
    await redis.decr(k);
  }
}
