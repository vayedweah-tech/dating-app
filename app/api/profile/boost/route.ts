import { NextResponse } from "next/server";
import { isPremium } from "@/lib/premium";
import { prisma } from "@/lib/prisma";
import { getRedis } from "@/lib/redis";
import { requireAuth } from "@/lib/session";

const BOOST_DURATION_MS = 30 * 60 * 1000;
const BOOST_COOLDOWN_SECONDS = 24 * 60 * 60;

/** Premium-only: one 30-minute discovery boost per calendar day. */
export async function POST() {
  const session = await requireAuth();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    include: { profile: true },
  });
  if (!user?.profile) {
    return NextResponse.json({ error: "Profile required" }, { status: 422 });
  }
  if (!isPremium(user)) {
    return NextResponse.json(
      { error: "Premium required", code: "PREMIUM_REQUIRED" },
      { status: 403 }
    );
  }

  const now = new Date();

  if (user.profile.boostedUntil && user.profile.boostedUntil > now) {
    return NextResponse.json(
      { error: "Boost already active", boostedUntil: user.profile.boostedUntil },
      { status: 409 }
    );
  }

  // Daily cooldown: Redis key `boost:<userId>` with 24h TTL, falling back
  // to the lastBoostAt column when Redis is unavailable.
  const redis = getRedis();
  if (redis) {
    const acquired = await redis.set(
      `boost:${user.id}`,
      now.toISOString(),
      "EX",
      BOOST_COOLDOWN_SECONDS,
      "NX"
    );
    if (acquired !== "OK") {
      return NextResponse.json(
        { error: "You've already used today's boost", code: "BOOST_USED" },
        { status: 429 }
      );
    }
  } else {
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);
    if (user.profile.lastBoostAt && user.profile.lastBoostAt >= startOfDay) {
      return NextResponse.json(
        { error: "You've already used today's boost", code: "BOOST_USED" },
        { status: 429 }
      );
    }
  }

  const boostedUntil = new Date(now.getTime() + BOOST_DURATION_MS);
  await prisma.profile.update({
    where: { userId: user.id },
    data: { boostedUntil, lastBoostAt: now },
  });

  return NextResponse.json({ ok: true, boostedUntil: boostedUntil.toISOString() });
}
