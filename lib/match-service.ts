import { MatchStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { generateIcebreakersForMatch } from "@/lib/icebreakers";
import { whatsappService } from "@/services/whatsapp";
import { sendPushToUser } from "@/services/push";

export async function createMatchWithExtras(userAId: string, userBId: string) {
  const [sortedA, sortedB] = [userAId, userBId].sort();

  const existing = await prisma.match.findUnique({
    where: { userAId_userBId: { userAId: sortedA, userBId: sortedB } },
    include: { icebreakers: true },
  });

  if (existing) {
    if (existing.status !== MatchStatus.ACTIVE) {
      await prisma.match.update({
        where: { id: existing.id },
        data: { status: MatchStatus.ACTIVE },
      });
    }
    return existing;
  }

  const match = await prisma.match.create({
    data: { userAId: sortedA, userBId: sortedB },
  });

  await generateIcebreakersForMatch(match.id, sortedA, sortedB);
  await notifyNewMatch(match.id, sortedA, sortedB);

  return match;
}

async function notifyNewMatch(matchId: string, userAId: string, userBId: string) {
  const users = await prisma.user.findMany({
    where: { id: { in: [userAId, userBId] } },
    include: { profile: true },
  });

  const userA = users.find((u) => u.id === userAId);
  const userB = users.find((u) => u.id === userBId);

  if (!userA || !userB) return;

  await Promise.all([
    whatsappService.sendNotification({
      type: "new_match",
      recipientPhone: userA.whatsappNumber,
      params: {
        name: userB.profile?.name ?? "Someone",
        matchId,
      },
    }),
    whatsappService.sendNotification({
      type: "new_match",
      recipientPhone: userB.whatsappNumber,
      params: {
        name: userA.profile?.name ?? "Someone",
        matchId,
      },
    }),
    sendPushToUser(userAId, {
      title: "It's a match! 💫",
      body: `You and ${userB.profile?.name ?? "someone"} liked each other.`,
      url: `/chat/${matchId}`,
    }),
    sendPushToUser(userBId, {
      title: "It's a match! 💫",
      body: `You and ${userA.profile?.name ?? "someone"} liked each other.`,
      url: `/chat/${matchId}`,
    }),
  ]);
}

export async function assertMatchAccess(matchId: string, userId: string) {
  const match = await prisma.match.findUnique({
    where: { id: matchId },
    include: {
      userA: { include: { profile: true } },
      userB: { include: { profile: true } },
    },
  });

  if (!match || match.status !== MatchStatus.ACTIVE) return null;
  if (match.userAId !== userId && match.userBId !== userId) return null;

  const otherUser = match.userAId === userId ? match.userB : match.userA;

  return { match, otherUser };
}
