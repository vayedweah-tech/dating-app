import { NextResponse } from "next/server";
import { MatchStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/session";
import { emitToMatch } from "@/lib/socket-emit";

export async function POST(
  _request: Request,
  { params }: { params: { matchId: string } }
) {
  const session = await requireAuth();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const match = await prisma.match.findUnique({
    where: { id: params.matchId },
    include: { whatsappHandoff: true },
  });

  if (
    !match ||
    (match.userAId !== session.user.id && match.userBId !== session.user.id)
  ) {
    return NextResponse.json({ error: "Match not found" }, { status: 404 });
  }

  await prisma.$transaction([
    prisma.match.update({
      where: { id: match.id },
      data: { status: MatchStatus.UNMATCHED },
    }),
    // Privacy rule: revoke the WhatsApp handoff so no further
    // deep links can be generated for this match.
    ...(match.whatsappHandoff
      ? [
          prisma.whatsappHandoff.update({
            where: { matchId: match.id },
            data: { activatedAt: null, userAConsented: false, userBConsented: false },
          }),
        ]
      : []),
  ]);

  await emitToMatch(match.id, "match:unmatched", { matchId: match.id });

  return NextResponse.json({ ok: true });
}
