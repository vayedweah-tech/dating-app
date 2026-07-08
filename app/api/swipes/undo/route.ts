import { NextResponse } from "next/server";
import { UNDO_WINDOW_MS } from "@/lib/discover";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/session";
import { decrementSwipeCount } from "@/lib/swipe-limit";

export async function POST() {
  const session = await requireAuth();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const lastSwipe = await prisma.swipe.findFirst({
    where: { swiperId: session.user.id },
    orderBy: { createdAt: "desc" },
  });

  if (!lastSwipe) {
    return NextResponse.json({ error: "Nothing to undo" }, { status: 404 });
  }

  const elapsed = Date.now() - lastSwipe.createdAt.getTime();
  if (elapsed > UNDO_WINDOW_MS) {
    return NextResponse.json(
      { error: "Undo window expired (5 seconds)" },
      { status: 400 }
    );
  }

  await prisma.swipe.delete({ where: { id: lastSwipe.id } });
  await decrementSwipeCount(session.user.id);

  return NextResponse.json({
    ok: true,
    undoneSwipedId: lastSwipe.swipedId,
    direction: lastSwipe.direction,
  });
}
