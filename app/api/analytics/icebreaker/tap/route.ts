import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/session";

const schema = z.object({ icebreakerId: z.string() });

/**
 * Records an icebreaker tap: the user inserted or sent the chip.
 * First tap wins — tappedAt is only set once, and the template's tap
 * counter increments only on that first tap.
 */
export async function POST(request: Request) {
  const session = await requireAuth();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "icebreakerId required" }, { status: 400 });
  }

  const icebreaker = await prisma.icebreaker.findUnique({
    where: { id: parsed.data.icebreakerId },
    include: { match: true },
  });
  if (
    !icebreaker ||
    (icebreaker.match.userAId !== session.user.id &&
      icebreaker.match.userBId !== session.user.id)
  ) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  if (icebreaker.tappedAt) {
    return NextResponse.json({ ok: true, deduped: true });
  }

  await prisma.$transaction([
    prisma.icebreaker.update({
      where: { id: icebreaker.id },
      data: { tappedAt: new Date() },
    }),
    ...(icebreaker.templateId
      ? [
          prisma.icebreakerTemplate.update({
            where: { id: icebreaker.templateId },
            data: { taps: { increment: 1 } },
          }),
        ]
      : []),
  ]);

  return NextResponse.json({ ok: true });
}
