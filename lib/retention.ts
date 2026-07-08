/**
 * Retention nudges — three daily rules, no ML:
 *
 *  1. "Gone quiet": user has an active match with no messages in the last
 *     3 days (and the match is older than 3 days) → nudge_quiet_match with
 *     the partner's first name.
 *  2. "Come back": user hasn't opened the app in 5 days (lastActiveAt) →
 *     nudge_return.
 *  3. "New likes": FREE user with 3+ pending likes → nudge_pending_likes
 *     with the count (soft premium upsell).
 *
 * Scheduled daily at 9:00 UTC from the socket-server. All three respect the
 * weekly digest opt-out toggle. Each nudge type is deduped per user with a
 * Redis marker (nudge_sent:<type>:<userId>) so users aren't pinged every
 * single day: quiet-match/pending-likes every 3 days, return every 5 days.
 * At most one nudge per user per run (priority: quiet match > likes > return).
 */
import {
  MatchStatus,
  SubscriptionStatus,
  UserRole,
  VerifiedStatus,
  type User,
} from "@prisma/client";
import { prisma } from "./prisma";
import { getRedis } from "./redis";
import { countPendingLikes } from "./pending-likes";
import { whatsappService } from "../services/whatsapp";

const DAY_MS = 24 * 60 * 60 * 1000;
const QUIET_MATCH_DAYS = 3;
const RETURN_DAYS = 5;
const PENDING_LIKES_THRESHOLD = 3;

const NUDGE_DEDUPE_TTL: Record<string, number> = {
  nudge_quiet_match: 3 * 24 * 60 * 60,
  nudge_return: 5 * 24 * 60 * 60,
  nudge_pending_likes: 3 * 24 * 60 * 60,
};

export type NudgeResult = {
  sent: { userId: string; type: string }[];
  skipped: { userId: string; reason: string }[];
};

async function alreadyNudged(type: string, userId: string, force: boolean): Promise<boolean> {
  if (force) return false;
  const redis = getRedis();
  if (!redis) return false;
  const fresh = await redis.set(
    `nudge_sent:${type}:${userId}`,
    "1",
    "EX",
    NUDGE_DEDUPE_TTL[type],
    "NX"
  );
  return fresh !== "OK";
}

/** Rule 1: active match with no messages in the last 3 days. */
async function quietMatchPartnerName(user: User, cutoff: Date): Promise<string | null> {
  const matches = await prisma.match.findMany({
    where: {
      status: MatchStatus.ACTIVE,
      matchedAt: { lt: cutoff },
      OR: [{ userAId: user.id }, { userBId: user.id }],
    },
    include: {
      messages: { orderBy: { sentAt: "desc" }, take: 1 },
      userA: { include: { profile: { select: { name: true } } } },
      userB: { include: { profile: { select: { name: true } } } },
    },
  });

  for (const match of matches) {
    const last = match.messages[0];
    if (last && last.sentAt >= cutoff) continue;
    const other = match.userAId === user.id ? match.userB : match.userA;
    const firstName = other.profile?.name?.split(" ")[0];
    if (firstName) return firstName;
  }
  return null;
}

export async function runRetentionNudges(opts: { force?: boolean } = {}): Promise<NudgeResult> {
  const force = opts.force ?? false;
  const now = Date.now();
  const quietCutoff = new Date(now - QUIET_MATCH_DAYS * DAY_MS);
  const returnCutoff = new Date(now - RETURN_DAYS * DAY_MS);
  const result: NudgeResult = { sent: [], skipped: [] };

  const users = await prisma.user.findMany({
    where: {
      verifiedStatus: VerifiedStatus.VERIFIED,
      role: { not: UserRole.BANNED },
    },
  });

  for (const user of users) {
    if (!user.weeklyDigestEnabled) {
      result.skipped.push({ userId: user.id, reason: "opted_out" });
      continue;
    }
    if (!user.whatsappNumber) continue;

    // Rule 1 — gone quiet
    const partnerName = await quietMatchPartnerName(user, quietCutoff);
    if (partnerName) {
      if (!(await alreadyNudged("nudge_quiet_match", user.id, force))) {
        await whatsappService.sendNotification({
          type: "nudge_quiet_match",
          recipientPhone: user.whatsappNumber,
          params: { partnerName },
        });
        result.sent.push({ userId: user.id, type: "nudge_quiet_match" });
        continue;
      }
      result.skipped.push({ userId: user.id, reason: "quiet_match_deduped" });
    }

    // Rule 3 — pending likes (FREE users only)
    if (user.subscriptionStatus === SubscriptionStatus.FREE) {
      const pendingLikes = await countPendingLikes(user.id);
      if (pendingLikes >= PENDING_LIKES_THRESHOLD) {
        if (!(await alreadyNudged("nudge_pending_likes", user.id, force))) {
          await whatsappService.sendNotification({
            type: "nudge_pending_likes",
            recipientPhone: user.whatsappNumber,
            params: { count: String(pendingLikes) },
          });
          result.sent.push({ userId: user.id, type: "nudge_pending_likes" });
          continue;
        }
        result.skipped.push({ userId: user.id, reason: "pending_likes_deduped" });
      }
    }

    // Rule 2 — hasn't opened the app in 5 days
    if (user.lastActiveAt < returnCutoff) {
      if (!(await alreadyNudged("nudge_return", user.id, force))) {
        await whatsappService.sendNotification({
          type: "nudge_return",
          recipientPhone: user.whatsappNumber,
          params: {},
        });
        result.sent.push({ userId: user.id, type: "nudge_return" });
        continue;
      }
      result.skipped.push({ userId: user.id, reason: "return_deduped" });
    }
  }

  console.log(
    `[nudges] Sent ${result.sent.length}, skipped ${result.skipped.length}${force ? " (forced)" : ""}`
  );
  return result;
}

/**
 * Daily housekeeping run alongside the nudges: ticks down referral bonus
 * premium days (each claimed day grants 24h of premium access).
 */
export async function decrementReferralBonusDays(): Promise<number> {
  const { count } = await prisma.user.updateMany({
    where: { referralBonusDaysRemaining: { gt: 0 } },
    data: { referralBonusDaysRemaining: { decrement: 1 } },
  });
  if (count > 0) console.log(`[nudges] Decremented referral bonus days for ${count} user(s)`);
  return count;
}
