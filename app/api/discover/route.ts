import { NextResponse } from "next/server";
import { GenderPreference, VerifiedStatus } from "@prisma/client";
import { DAILY_SWIPE_LIMIT, scoreCandidate } from "@/lib/discover";
import { isPremium } from "@/lib/premium";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/session";
import { getSwipeCountToday } from "@/lib/swipe-limit";

export async function GET() {
  const session = await requireAuth();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    include: {
      profile: true,
      interests: { include: { interest: true } },
    },
  });

  if (!user?.profile) {
    return NextResponse.json({ error: "Profile required" }, { status: 422 });
  }

  if (user.verifiedStatus !== VerifiedStatus.VERIFIED) {
    return NextResponse.json({ error: "Not verified" }, { status: 403 });
  }

  // Activity tracking for retention nudges — throttled to one write/hour
  if (Date.now() - user.lastActiveAt.getTime() > 60 * 60 * 1000) {
    void prisma.user
      .update({ where: { id: user.id }, data: { lastActiveAt: new Date() } })
      .catch(() => {});
  }

  const premium = isPremium(user);

  const swipeCountToday = await getSwipeCountToday(user.id);

  if (!premium && swipeCountToday >= DAILY_SWIPE_LIMIT) {
    return NextResponse.json({
      candidates: [],
      limitReached: true,
      swipeCountToday,
      dailyLimit: DAILY_SWIPE_LIMIT,
      premium,
    });
  }

  const swipedIds = (
    await prisma.swipe.findMany({
      where: {
        OR: [{ swiperId: user.id }, { swipedId: user.id }],
      },
      select: { swiperId: true, swipedId: true },
    })
  ).flatMap((s) => [s.swiperId, s.swipedId]);

  const excludeIds = new Set([user.id, ...swipedIds]);

  const candidates = await prisma.user.findMany({
    where: {
      id: { notIn: Array.from(excludeIds) },
      verifiedStatus: VerifiedStatus.VERIFIED,
      profile: { isNot: null },
    },
    include: {
      profile: true,
      interests: { include: { interest: true } },
    },
    take: 100,
  });

  const genderPreferences =
    user.genderPreferences.length > 0
      ? user.genderPreferences
      : [user.genderPreference];

  // Boosted profiles (boostedUntil > now) rank ahead of matchScore sorting.
  // The boost is intentionally invisible in the card UI.
  const now = new Date();
  const boostedIds = new Set(
    candidates
      .filter((c) => c.profile?.boostedUntil && c.profile.boostedUntil > now)
      .map((c) => c.id)
  );

  const scored = candidates
    .map((c) =>
      scoreCandidate(
        {
          ...user,
          genderPreferences: genderPreferences as GenderPreference[],
          profile: user.profile!,
        },
        {
          ...c,
          genderPreferences:
            c.genderPreferences.length > 0
              ? c.genderPreferences
              : [c.genderPreference],
        }
      )
    )
    .filter((c): c is NonNullable<typeof c> => c !== null)
    .sort((a, b) => {
      const aBoosted = boostedIds.has(a.userId) ? 1 : 0;
      const bBoosted = boostedIds.has(b.userId) ? 1 : 0;
      if (aBoosted !== bBoosted) return bBoosted - aBoosted;
      return b.matchScore - a.matchScore;
    })
    .slice(0, 20);

  return NextResponse.json({
    candidates: scored,
    limitReached: false,
    swipeCountToday,
    dailyLimit: DAILY_SWIPE_LIMIT,
    premium,
    remaining: premium ? null : DAILY_SWIPE_LIMIT - swipeCountToday,
  });
}
