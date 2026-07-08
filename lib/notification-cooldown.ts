/**
 * Cooldown for WhatsApp "new message" notifications: at most one per
 * match+recipient per 10 minutes. Redis-backed (`wa_cooldown:<matchId>:*`
 * keys with a 10-minute TTL) with an in-memory fallback for local dev.
 */
import { getRedis } from "./redis";

const COOLDOWN_SECONDS = 10 * 60;
const memCooldowns = new Map<string, number>();

export async function canSendMessageNotification(
  matchId: string,
  recipientId: string
): Promise<boolean> {
  const redis = getRedis();
  const key = `wa_cooldown:${matchId}:${recipientId}`;

  if (redis) {
    // SET NX EX — returns OK only if the key didn't exist (cooldown not active)
    const result = await redis.set(key, Date.now().toString(), "EX", COOLDOWN_SECONDS, "NX");
    return result === "OK";
  }

  const last = memCooldowns.get(key);
  if (last && Date.now() - last < COOLDOWN_SECONDS * 1000) return false;
  memCooldowns.set(key, Date.now());
  return true;
}

export async function resetCooldown(matchId: string, recipientId: string): Promise<void> {
  const redis = getRedis();
  const key = `wa_cooldown:${matchId}:${recipientId}`;
  if (redis) {
    await redis.del(key);
    return;
  }
  memCooldowns.delete(key);
}
