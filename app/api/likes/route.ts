import { NextResponse } from "next/server";
import { GenderPreference, SwipeDirection, VerifiedStatus } from "@prisma/client";
import { scoreCandidate } from "@/lib/discover";
import { isPremium } from "@/lib/premium";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/session";
import { signMediaUrls } from "@/services/cloudinary";

export const dynamic = "force-dynamic";

/**
 * "See who liked you" — pending likes (they liked me, I haven't swiped back).
 * FREE users get a count only; PREMIUM users get full profiles sorted by
 * matchScore. Enforced server-side: no photos ever leave the API for FREE users.
 */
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

  // Users I already responded to (any direction) are no longer "pending"
  const mydSwipes = await prisma.swipe.findMany({
    where: { swiperId: user.id },
    select: { swipedId: true },
  });
  const respondedIds = new Set(mydSwipes.map((s) => s.swipedId));

  const incomingLikes = await prisma.swipe.findMany({
    where: {
      swipedId: user.id,
      direction: SwipeDirection.LIKE,
      swiperId: { notIn: Array.from(respondedIds) },
    },
    include: {
      swiper: {
        include: {
          profile: true,
          interests: { include: { interest: true } },
        },
      },
    },
  });

  const pending = incomingLikes.filter(
    (s) =>
      s.swiper.verifiedStatus === VerifiedStatus.VERIFIED &&
      s.swiper.profile !== null
  );

  const premium = isPremium(user);

  if (!premium) {
    return NextResponse.json({ premium: false, count: pending.length });
  }

  const genderPreferences =
    user.genderPreferences.length > 0
      ? user.genderPreferences
      : [user.genderPreference];

  const profiles = pending
    .map((s) => {
      const candidate = s.swiper;
      const scored = scoreCandidate(
        {
          ...user,
          genderPreferences: genderPreferences as GenderPreference[],
          profile: user.profile!,
        },
        {
          ...candidate,
          genderPreferences:
            candidate.genderPreferences.length > 0
              ? candidate.genderPreferences
              : [candidate.genderPreference],
        }
      );
      // Someone who liked us should stay visible even if they fall slightly
      // outside our filters — fall back to a basic card with score 0.
      return (
        scored ?? {
          userId: candidate.id,
          name: candidate.profile?.name ?? "Someone",
          age: 0,
          city: candidate.profile?.city ?? null,
          bio: candidate.profile?.bio ?? null,
          photos: signMediaUrls(candidate.profile?.photos ?? []),
          sharedInterests: [],
          matchScore: 0,
          distanceKm: null,
        }
      );
    })
    .sort((a, b) => b.matchScore - a.matchScore);

  return NextResponse.json({ premium: true, count: profiles.length, profiles });
}
