import { NextResponse } from "next/server";
import { MatchStatus, SwipeDirection } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/session";
import { emitToMatch } from "@/lib/socket-emit";

const schema = z.object({
  blockedId: z.string(),
});

/**
 * Blocking = a permanent PASS swipe (never re-appears in discovery)
 * plus unmatching any existing active match so the chat is hidden.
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

  const { blockedId } = parsed.data;
  if (blockedId === session.user.id) {
    return NextResponse.json({ error: "Cannot block yourself" }, { status: 400 });
  }

  await prisma.swipe.upsert({
    where: {
      swiperId_swipedId: { swiperId: session.user.id, swipedId: blockedId },
    },
    create: {
      swiperId: session.user.id,
      swipedId: blockedId,
      direction: SwipeDirection.PASS,
    },
    update: { direction: SwipeDirection.PASS },
  });

  const [userAId, userBId] = [session.user.id, blockedId].sort();
  const match = await prisma.match.findUnique({
    where: { userAId_userBId: { userAId, userBId } },
    include: { whatsappHandoff: true },
  });

  if (match && match.status === MatchStatus.ACTIVE) {
    await prisma.$transaction([
      prisma.match.update({
        where: { id: match.id },
        data: { status: MatchStatus.UNMATCHED },
      }),
      ...(match.whatsappHandoff
        ? [
            prisma.whatsappHandoff.update({
              where: { matchId: match.id },
              data: {
                activatedAt: null,
                userAConsented: false,
                userBConsented: false,
              },
            }),
          ]
        : []),
    ]);
    await emitToMatch(match.id, "match:unmatched", { matchId: match.id });
  }

  return NextResponse.json({ ok: true });
}
