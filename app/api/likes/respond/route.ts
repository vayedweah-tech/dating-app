import { NextResponse } from "next/server";
import { SwipeDirection, VerifiedStatus } from "@prisma/client";
import { z } from "zod";
import { createMatchWithExtras } from "@/lib/match-service";
import { isPremium } from "@/lib/premium";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/session";
import { signMediaUrl } from "@/services/cloudinary";

function signOptional(url: string | undefined | null): string | null {
  return url ? signMediaUrl(url) : null;
}

const schema = z.object({
  userId: z.string(),
  direction: z.enum(["LIKE", "PASS"]),
});

/**
 * Premium-only: respond to a pending like from the /likes page.
 * Does NOT count against the daily swipe limit.
 * A LIKE here always creates a match (the other user already liked us).
 */
export async function POST(request: Request) {
  const session = await requireAuth();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json();
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    include: { profile: true },
  });
  if (!user || user.verifiedStatus !== VerifiedStatus.VERIFIED) {
    return NextResponse.json({ error: "Not verified" }, { status: 403 });
  }
  if (!isPremium(user)) {
    return NextResponse.json(
      { error: "Premium required", code: "PREMIUM_REQUIRED" },
      { status: 403 }
    );
  }

  const { userId: targetId, direction } = parsed.data;

  // Must be an actual pending like — prevents using this route
  // as an unlimited free-swipe backdoor.
  const incoming = await prisma.swipe.findUnique({
    where: { swiperId_swipedId: { swiperId: targetId, swipedId: user.id } },
  });
  if (!incoming || incoming.direction !== SwipeDirection.LIKE) {
    return NextResponse.json(
      { error: "No pending like from this user" },
      { status: 404 }
    );
  }

  await prisma.swipe.upsert({
    where: { swiperId_swipedId: { swiperId: user.id, swipedId: targetId } },
    create: {
      swiperId: user.id,
      swipedId: targetId,
      direction: direction as SwipeDirection,
    },
    update: { direction: direction as SwipeDirection },
  });

  if (direction === "PASS") {
    return NextResponse.json({ ok: true, matched: false });
  }

  const [userAId, userBId] = [user.id, targetId].sort();
  const match = await createMatchWithExtras(userAId, userBId);

  const matchedUser = await prisma.user.findUnique({
    where: { id: targetId },
    include: { profile: true },
  });

  return NextResponse.json({
    ok: true,
    matched: true,
    matchId: match.id,
    matchedUser: {
      userId: targetId,
      name: matchedUser?.profile?.name ?? "Someone",
      photo: signOptional(matchedUser?.profile?.photos[0]),
    },
    myPhoto: signOptional(user.profile?.photos[0]),
  });
}
