import { NextResponse } from "next/server";
import { SwipeDirection, VerifiedStatus } from "@prisma/client";
import { z } from "zod";
import { DAILY_SWIPE_LIMIT } from "@/lib/discover";
import { createMatchWithExtras } from "@/lib/match-service";
import { isPremium } from "@/lib/premium";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/session";
import { getSwipeCountToday, incrementSwipeCount } from "@/lib/swipe-limit";
import { signMediaUrl } from "@/services/cloudinary";

function signOptional(url: string | undefined | null): string | null {
  return url ? signMediaUrl(url) : null;
}

const schema = z.object({
  swipedId: z.string(),
  direction: z.enum(["LIKE", "PASS"]),
});

export async function POST(request: Request) {
  const session = await requireAuth();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await request.json();
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid swipe" }, { status: 400 });
    }

    const { swipedId, direction } = parsed.data;

    if (swipedId === session.user.id) {
      return NextResponse.json({ error: "Cannot swipe yourself" }, { status: 400 });
    }

    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      include: { profile: true },
    });

    if (!user || user.verifiedStatus !== VerifiedStatus.VERIFIED) {
      return NextResponse.json({ error: "Not verified" }, { status: 403 });
    }

    // Premium gate: FREE users are capped at DAILY_SWIPE_LIMIT/day
    // (Redis-backed counter with a fallback to counting DB rows)
    if (!isPremium(user)) {
      const swipeCountToday = await getSwipeCountToday(user.id);

      if (swipeCountToday >= DAILY_SWIPE_LIMIT) {
        return NextResponse.json(
          { error: "Daily swipe limit reached", code: "SWIPE_LIMIT" },
          { status: 429 }
        );
      }
    }

    const existing = await prisma.swipe.findUnique({
      where: {
        swiperId_swipedId: { swiperId: user.id, swipedId },
      },
    });

    if (existing) {
      return NextResponse.json({ error: "Already swiped" }, { status: 409 });
    }

    await prisma.swipe.create({
      data: {
        swiperId: user.id,
        swipedId,
        direction: direction as SwipeDirection,
      },
    });
    await incrementSwipeCount(user.id);

    if (direction === "LIKE") {
      const reciprocal = await prisma.swipe.findUnique({
        where: {
          swiperId_swipedId: { swiperId: swipedId, swipedId: user.id },
        },
      });

      if (reciprocal?.direction === "LIKE") {
        const [userAId, userBId] = [user.id, swipedId].sort();

        const match = await createMatchWithExtras(userAId, userBId);

        const matchedUser = await prisma.user.findUnique({
          where: { id: swipedId },
          include: { profile: true },
        });

        return NextResponse.json({
          ok: true,
          matched: true,
          matchId: match.id,
          matchedUser: {
            userId: swipedId,
            name: matchedUser?.profile?.name ?? "Someone",
            photo: signOptional(matchedUser?.profile?.photos[0]),
          },
          myPhoto: signOptional(user.profile?.photos[0]),
        });
      }
    }

    return NextResponse.json({ ok: true, matched: false });
  } catch (error) {
    console.error("[swipes]", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
