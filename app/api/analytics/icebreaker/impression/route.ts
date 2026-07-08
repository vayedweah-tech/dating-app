import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getRedis } from "@/lib/redis";
import { requireAuth } from "@/lib/session";

const schema = z.object({ matchId: z.string() });

/**
 * Records an icebreaker impression: the chips were rendered in a chat.
 * Deduplicated per user+match for 24h (Redis SET NX, in-memory fallback
 * covered by the client only firing once per mount).
 */
export async function POST(request: Request) {
  const session = await requireAuth();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "matchId required" }, { status: 400 });
  }
  const { matchId } = parsed.data;

  const match = await prisma.match.findUnique({ where: { id: matchId } });
  if (!match || (match.userAId !== session.user.id && match.userBId !== session.user.id)) {
    return NextResponse.json({ error: "Match not found" }, { status: 404 });
  }

  const redis = getRedis();
  if (redis) {
    const fresh = await redis.set(
      `ib_imp:${matchId}:${session.user.id}`,
      "1",
      "EX",
      24 * 60 * 60,
      "NX"
    );
    if (fresh !== "OK") {
      return NextResponse.json({ ok: true, deduped: true });
    }
  }

  const icebreakers = await prisma.icebreaker.findMany({
    where: { matchId, templateId: { not: null } },
    select: { templateId: true },
  });
  const templateIds = Array.from(
    new Set(icebreakers.map((i) => i.templateId).filter((id): id is string => Boolean(id)))
  );

  if (templateIds.length > 0) {
    await prisma.icebreakerTemplate.updateMany({
      where: { id: { in: templateIds } },
      data: { impressions: { increment: 1 } },
    });
  }

  return NextResponse.json({ ok: true, counted: templateIds.length });
}
