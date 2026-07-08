/**
 * Presence tracking for Socket.io.
 *
 * Redis-backed (hashes `presence:users` and `presence:match_rooms`) so
 * multiple Socket.io instances share state; falls back to in-memory maps
 * when REDIS_URL is not set.
 *
 * `presence:users` maps userId → open socket count (a user can have
 * multiple tabs); `presence:match_rooms` maps `matchId:userId` → socketId.
 */
import { getRedis } from "./redis";

const USERS_KEY = "presence:users";
const ROOMS_KEY = "presence:match_rooms";

// In-memory fallback (single instance only)
const memOnline = new Map<string, Set<string>>();
const memRooms = new Set<string>();

export async function setUserOnline(userId: string, socketId: string): Promise<void> {
  const redis = getRedis();
  if (redis) {
    await redis.hincrby(USERS_KEY, userId, 1);
    return;
  }
  if (!memOnline.has(userId)) memOnline.set(userId, new Set());
  memOnline.get(userId)!.add(socketId);
}

export async function setUserOffline(userId: string, socketId: string): Promise<void> {
  const redis = getRedis();
  if (redis) {
    const remaining = await redis.hincrby(USERS_KEY, userId, -1);
    if (remaining <= 0) await redis.hdel(USERS_KEY, userId);
    return;
  }
  const sockets = memOnline.get(userId);
  if (!sockets) return;
  sockets.delete(socketId);
  if (sockets.size === 0) memOnline.delete(userId);
}

export async function isUserOnline(userId: string): Promise<boolean> {
  const redis = getRedis();
  if (redis) {
    const count = await redis.hget(USERS_KEY, userId);
    return count !== null && parseInt(count, 10) > 0;
  }
  return memOnline.has(userId);
}

export async function joinMatchRoom(userId: string, matchId: string, socketId: string): Promise<void> {
  const redis = getRedis();
  if (redis) {
    await redis.hset(ROOMS_KEY, `${matchId}:${userId}`, socketId);
    return;
  }
  memRooms.add(`${matchId}:${userId}`);
}

export async function leaveMatchRoom(userId: string, matchId: string): Promise<void> {
  const redis = getRedis();
  if (redis) {
    await redis.hdel(ROOMS_KEY, `${matchId}:${userId}`);
    return;
  }
  memRooms.delete(`${matchId}:${userId}`);
}

export async function isUserInMatchChat(userId: string, matchId: string): Promise<boolean> {
  const redis = getRedis();
  if (redis) {
    return (await redis.hexists(ROOMS_KEY, `${matchId}:${userId}`)) === 1;
  }
  return memRooms.has(`${matchId}:${userId}`);
}
