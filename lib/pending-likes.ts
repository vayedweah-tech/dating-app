import { SwipeDirection } from "@prisma/client";
import { prisma } from "./prisma";

/**
 * Pending likes: people who liked this user and haven't been swiped back on.
 * Same definition as the /likes page.
 */
export async function countPendingLikes(userId: string): Promise<number> {
  const likes = await prisma.swipe.findMany({
    where: { swipedId: userId, direction: SwipeDirection.LIKE },
    select: { swiperId: true },
  });
  if (likes.length === 0) return 0;

  const responded = await prisma.swipe.findMany({
    where: {
      swiperId: userId,
      swipedId: { in: likes.map((l) => l.swiperId) },
    },
    select: { swipedId: true },
  });
  const respondedSet = new Set(responded.map((r) => r.swipedId));

  return likes.filter((l) => !respondedSet.has(l.swiperId)).length;
}
