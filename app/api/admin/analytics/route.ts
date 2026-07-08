import { NextRequest, NextResponse } from "next/server";
import {
  MessageType,
  SubscriptionStatus,
  SwipeDirection,
  VerifiedStatus,
} from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/session";

export const dynamic = "force-dynamic";

const RANGES: Record<string, number | null> = {
  "7d": 7,
  "30d": 30,
  "90d": 90,
  all: null,
};

function dateKey(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** Zero-filled per-day buckets between `from` and today (max 400 days). */
function dayBuckets(from: Date): string[] {
  const days: string[] = [];
  const cursor = new Date(dateKey(from));
  const today = new Date();
  let guard = 0;
  while (cursor <= today && guard < 400) {
    days.push(dateKey(cursor));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
    guard++;
  }
  return days;
}

function pct(numerator: number, denominator: number): number {
  return denominator > 0 ? Math.round((numerator / denominator) * 1000) / 10 : 0;
}

/**
 * GET /api/admin/analytics?range=7d|30d|90d|all
 * All growth/engagement metrics for the admin dashboard, computed
 * server-side from Postgres. Volumes at this stage are small enough to
 * group in JS; move to raw SQL aggregation if tables grow.
 */
export async function GET(request: NextRequest) {
  const session = await requireAdmin();
  if (!session) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const rangeParam = request.nextUrl.searchParams.get("range") ?? "30d";
  const rangeDays = RANGES[rangeParam] ?? 30;

  const earliest = await prisma.user.findFirst({
    orderBy: { createdAt: "asc" },
    select: { createdAt: true },
  });
  const from = rangeDays
    ? new Date(Date.now() - rangeDays * 24 * 60 * 60 * 1000)
    : (earliest?.createdAt ?? new Date());
  const days = dayBuckets(from);
  const inRange = { gte: from };

  // Sequential on purpose: a Promise.all burst here forces the connection
  // pool to open many connections at once, which the local dev proxy
  // handles poorly; latency difference is negligible for dashboard use
  const users = await prisma.user.findMany({
    select: {
      id: true,
      createdAt: true,
      verifiedStatus: true,
      subscriptionStatus: true,
      subscriptionExpiresAt: true,
      subscriptionStartedAt: true,
      profile: { select: { onboardingStep: true } },
    },
  });
  const swipes = await prisma.swipe.findMany({
    where: { createdAt: inRange },
    select: { createdAt: true, direction: true },
  });
  const matches = await prisma.match.findMany({
    where: { matchedAt: inRange },
    select: {
      id: true,
      matchedAt: true,
      userA: { select: { interests: { select: { interestId: true } } } },
      userB: { select: { interests: { select: { interestId: true } } } },
      _count: { select: { messages: true } },
    },
  });
  const messages = await prisma.message.findMany({
    where: { sentAt: inRange },
    select: { sentAt: true, type: true },
  });
  const handoffs = await prisma.whatsappHandoff.findMany({
    select: { activatedAt: true, match: { select: { matchedAt: true } } },
  });
  const icebreakerTemplates = await prisma.icebreakerTemplate.findMany({
    orderBy: [{ category: "asc" }, { variant: "asc" }],
  });

  // ── Signups per day ───────────────────────────────────────────────────
  const signupCounts = new Map<string, number>(days.map((d) => [d, 0]));
  const usersInRange = users.filter((u) => u.createdAt >= from);
  for (const u of usersInRange) {
    const key = dateKey(u.createdAt);
    if (signupCounts.has(key)) signupCounts.set(key, signupCounts.get(key)! + 1);
  }
  const signupsPerDay = days.map((date) => ({ date, signups: signupCounts.get(date) ?? 0 }));

  // ── Verification funnel (users created in range) ──────────────────────
  const signedUp = usersInRange.length;
  const onboardingComplete = usersInRange.filter(
    (u) => (u.profile?.onboardingStep ?? 0) >= 4
  ).length;
  const submitted = usersInRange.filter(
    (u) => u.verifiedStatus !== VerifiedStatus.UNVERIFIED
  ).length;
  const verified = usersInRange.filter(
    (u) => u.verifiedStatus === VerifiedStatus.VERIFIED
  ).length;
  const funnelStages = [
    { stage: "Signed up", count: signedUp },
    { stage: "Onboarding complete", count: onboardingComplete },
    { stage: "Submitted for review", count: submitted },
    { stage: "Verified", count: verified },
  ];
  const funnel = funnelStages.map((s, i) => ({
    ...s,
    dropOffPct: i === 0 ? 0 : pct(funnelStages[i - 1].count - s.count, funnelStages[i - 1].count),
  }));

  // ── Swipes / likes / matches ──────────────────────────────────────────
  const swipeCounts = new Map<string, { swipes: number; likes: number }>(
    days.map((d) => [d, { swipes: 0, likes: 0 }])
  );
  let totalLikes = 0;
  for (const s of swipes) {
    const bucket = swipeCounts.get(dateKey(s.createdAt));
    if (bucket) {
      bucket.swipes++;
      if (s.direction === SwipeDirection.LIKE) bucket.likes++;
    }
    if (s.direction === SwipeDirection.LIKE) totalLikes++;
  }
  const swipesPerDay = days.map((date) => ({ date, ...swipeCounts.get(date)! }));
  const likeRatePct = pct(totalLikes, swipes.length);
  // Each match consumes two likes — share of likes that became matches
  const matchRatePct = pct(matches.length * 2, totalLikes);

  // ── Messages per day by type ──────────────────────────────────────────
  const msgCounts = new Map<string, { text: number; voice: number; video: number }>(
    days.map((d) => [d, { text: 0, voice: 0, video: 0 }])
  );
  for (const m of messages) {
    const bucket = msgCounts.get(dateKey(m.sentAt));
    if (!bucket) continue;
    if (m.type === MessageType.TEXT) bucket.text++;
    else if (m.type === MessageType.VOICE) bucket.voice++;
    else bucket.video++;
  }
  const messagesPerDay = days.map((date) => ({ date, ...msgCounts.get(date)! }));

  // ── Premium ───────────────────────────────────────────────────────────
  const conversionCounts = new Map<string, number>(days.map((d) => [d, 0]));
  for (const u of users) {
    if (u.subscriptionStartedAt && u.subscriptionStartedAt >= from) {
      const key = dateKey(u.subscriptionStartedAt);
      if (conversionCounts.has(key)) conversionCounts.set(key, conversionCounts.get(key)! + 1);
    }
  }
  const now = new Date();
  const activePremium = users.filter(
    (u) =>
      u.subscriptionStatus === SubscriptionStatus.PREMIUM ||
      (u.subscriptionStatus === SubscriptionStatus.CANCELLED &&
        u.subscriptionExpiresAt &&
        u.subscriptionExpiresAt > now)
  ).length;
  const cancelled = users.filter(
    (u) => u.subscriptionStatus === SubscriptionStatus.CANCELLED
  ).length;
  const premiumEver = users.filter(
    (u) => u.subscriptionStartedAt || u.subscriptionStatus !== SubscriptionStatus.FREE
  ).length;
  const premium = {
    conversionsPerDay: days.map((date) => ({ date, conversions: conversionCounts.get(date) ?? 0 })),
    activePremium,
    churnRatePct: pct(cancelled, premiumEver),
  };

  // ── WhatsApp handoff activation ───────────────────────────────────────
  const handoffsInRange = handoffs.filter((h) => h.match.matchedAt >= from);
  const handoff = {
    totalMatches: matches.length,
    activated: handoffsInRange.filter((h) => h.activatedAt).length,
    activationRatePct: pct(
      handoffsInRange.filter((h) => h.activatedAt).length,
      matches.length
    ),
  };

  // ── Top interests ─────────────────────────────────────────────────────
  const interests = await prisma.interest.findMany({
    include: { _count: { select: { users: true } } },
  });
  const interestName = new Map(interests.map((i) => [i.id, i.name]));

  // Shared-interest stats per match
  const sharedStats = new Map<string, { matches: number; messages: number }>();
  for (const m of matches) {
    const aIds = new Set(m.userA.interests.map((i) => i.interestId));
    for (const b of m.userB.interests) {
      if (!aIds.has(b.interestId)) continue;
      const stat = sharedStats.get(b.interestId) ?? { matches: 0, messages: 0 };
      stat.matches++;
      stat.messages += m._count.messages;
      sharedStats.set(b.interestId, stat);
    }
  }

  const mostSelected = interests
    .map((i) => ({ name: i.name, selections: i._count.users }))
    .sort((a, b) => b.selections - a.selections)
    .slice(0, 10);

  const highestMatchRate = interests
    .map((i) => {
      const stat = sharedStats.get(i.id);
      return {
        name: i.name,
        matchesWhenShared: stat?.matches ?? 0,
        usersWithInterest: i._count.users,
        matchRatePct: pct(stat?.matches ?? 0, i._count.users),
      };
    })
    .filter((i) => i.matchesWhenShared > 0)
    .sort((a, b) => b.matchRatePct - a.matchRatePct)
    .slice(0, 10);

  const highestMessageRate = Array.from(sharedStats.entries())
    .map(([id, stat]) => ({
      name: interestName.get(id) ?? "Unknown",
      matchesWhenShared: stat.matches,
      avgMessagesPerMatch:
        stat.matches > 0 ? Math.round((stat.messages / stat.matches) * 10) / 10 : 0,
    }))
    .sort((a, b) => b.avgMessagesPerMatch - a.avgMessagesPerMatch)
    .slice(0, 10);

  // ── Icebreaker A/B ────────────────────────────────────────────────────
  const icebreakerRows = icebreakerTemplates.map((t) => ({
    id: t.id,
    category: t.category,
    variant: t.variant,
    prompt: t.prompt,
    impressions: t.impressions,
    taps: t.taps,
    messagesTriggered: t.messagesTriggered,
    tapRatePct: pct(t.taps, t.impressions),
    conversionRatePct: pct(t.messagesTriggered, t.taps),
  }));
  // Winner per category: highest conversion rate, ties broken by tap rate.
  // Only declared once the category has any data at all.
  const winners = new Map<string, string>();
  const categories = Array.from(new Set(icebreakerRows.map((r) => r.category)));
  for (const category of categories) {
    const rows = icebreakerRows
      .filter((r) => r.category === category && r.impressions + r.taps > 0)
      .sort(
        (a, b) =>
          b.conversionRatePct - a.conversionRatePct || b.tapRatePct - a.tapRatePct
      );
    if (rows.length > 0) winners.set(category, rows[0].variant);
  }
  const icebreakers = icebreakerRows.map((r) => ({
    ...r,
    winner: winners.get(r.category) === r.variant,
  }));

  return NextResponse.json({
    range: rangeParam,
    from: from.toISOString(),
    signupsPerDay,
    funnel,
    swipesPerDay,
    likeRatePct,
    matchRatePct,
    totalSwipes: swipes.length,
    totalMatches: matches.length,
    messagesPerDay,
    totalMessages: messages.length,
    premium,
    handoff,
    topInterests: { mostSelected, highestMatchRate, highestMessageRate },
    icebreakers,
  });
}
