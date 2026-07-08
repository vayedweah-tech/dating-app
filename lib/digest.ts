/**
 * Weekly digest — WhatsApp notification summarizing the past 7 days.
 *
 * Scheduled hourly from the socket-server (node-cron); each tick sends to
 * users whose approximate local time is Sunday 10:00 AM. Local time is
 * derived from Profile.longitude (15° ≈ 1 hour), falling back to UTC.
 *
 * A user receives the digest only if ALL hold:
 *  - VERIFIED, not banned, has a WhatsApp number
 *  - weeklyDigestEnabled (the /settings toggle)
 *  - at least one new match or pending like in the past 7 days
 *  - no new_message WhatsApp notification in the last 24h (they're active;
 *    tracked via the Redis key wa_msg_notif:<userId>)
 *  - not already sent this week (Redis digest_sent:<userId>, 6-day TTL)
 *
 * `force` (admin test trigger) bypasses the local-time and weekly-dedupe
 * checks but still respects opt-out, eligibility, and the active cooldown.
 */
import { MatchStatus, UserRole, VerifiedStatus } from "@prisma/client";
import { prisma } from "./prisma";
import { getRedis } from "./redis";
import { countPendingLikes } from "./pending-likes";
import { whatsappService } from "../services/whatsapp";

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

export type DigestResult = {
  sent: string[];
  skipped: { userId: string; reason: string }[];
};

function localTimezoneOffsetHours(longitude: number | null | undefined): number {
  if (longitude == null) return 0;
  return Math.round(longitude / 15);
}

function isLocalSundayTen(now: Date, offsetHours: number): boolean {
  const local = new Date(now.getTime() + offsetHours * 60 * 60 * 1000);
  return local.getUTCDay() === 0 && local.getUTCHours() === 10;
}

/** Top shared interest between two users (for the digest body), or null. */
async function topSharedInterest(userAId: string, userBId: string): Promise<string | null> {
  const [a, b] = await Promise.all([
    prisma.userInterest.findMany({
      where: { userId: userAId },
      include: { interest: true },
      orderBy: { rank: "asc" },
    }),
    prisma.userInterest.findMany({ where: { userId: userBId }, select: { interestId: true } }),
  ]);
  const bIds = new Set(b.map((i) => i.interestId));
  return a.find((i) => bIds.has(i.interestId))?.interest.name ?? null;
}

export async function runWeeklyDigest(opts: { force?: boolean } = {}): Promise<DigestResult> {
  const now = new Date();
  const weekAgo = new Date(now.getTime() - WEEK_MS);
  const redis = getRedis();
  const result: DigestResult = { sent: [], skipped: [] };

  const users = await prisma.user.findMany({
    where: {
      verifiedStatus: VerifiedStatus.VERIFIED,
      role: { not: UserRole.BANNED },
    },
    include: { profile: { select: { longitude: true, name: true } } },
  });

  for (const user of users) {
    if (!user.weeklyDigestEnabled) {
      result.skipped.push({ userId: user.id, reason: "opted_out" });
      continue;
    }
    if (!user.whatsappNumber) continue;

    if (!opts.force) {
      const offset = localTimezoneOffsetHours(user.profile?.longitude);
      if (!isLocalSundayTen(now, offset)) continue;
    }

    // Active users already got a new_message notification recently
    if (redis && (await redis.exists(`wa_msg_notif:${user.id}`))) {
      result.skipped.push({ userId: user.id, reason: "recent_message_notification" });
      continue;
    }

    const newMatches = await prisma.match.findMany({
      where: {
        status: MatchStatus.ACTIVE,
        matchedAt: { gte: weekAgo },
        OR: [{ userAId: user.id }, { userBId: user.id }],
      },
      orderBy: { matchedAt: "desc" },
    });
    const pendingLikeCount = await countPendingLikes(user.id);

    if (newMatches.length === 0 && pendingLikeCount === 0) {
      result.skipped.push({ userId: user.id, reason: "no_activity" });
      continue;
    }

    // Weekly dedupe (checked late so force-testing doesn't burn the slot)
    if (!opts.force && redis) {
      const fresh = await redis.set(`digest_sent:${user.id}`, "1", "EX", 6 * 24 * 60 * 60, "NX");
      if (fresh !== "OK") {
        result.skipped.push({ userId: user.id, reason: "already_sent_this_week" });
        continue;
      }
    }

    let topInterestMatch: string | null = null;
    if (newMatches.length > 0) {
      const latest = newMatches[0];
      const otherId = latest.userAId === user.id ? latest.userBId : latest.userAId;
      topInterestMatch = await topSharedInterest(user.id, otherId);
    }

    await whatsappService.sendNotification({
      type: "weekly_digest",
      recipientPhone: user.whatsappNumber,
      params: {
        newMatchCount: String(newMatches.length),
        pendingLikeCount: String(pendingLikeCount),
        topInterestMatch: topInterestMatch ?? "shared interests",
      },
    });
    result.sent.push(user.id);
  }

  console.log(
    `[digest] Sent ${result.sent.length}, skipped ${result.skipped.length}${opts.force ? " (forced)" : ""}`
  );
  return result;
}
