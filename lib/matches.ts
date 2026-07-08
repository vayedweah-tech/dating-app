import { MatchStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { signMediaUrl } from "@/services/cloudinary";

export type MatchListItem = {
  matchId: string;
  otherUser: { id: string; name: string; photo: string | null };
  lastMessage: {
    content: string;
    type: string;
    sentAt: string;
    isMine: boolean;
  } | null;
  unreadCount: number;
  matchedAt: string;
};

export async function getMatchListForUser(
  userId: string
): Promise<MatchListItem[]> {
  const matches = await prisma.match.findMany({
    where: {
      status: MatchStatus.ACTIVE,
      OR: [{ userAId: userId }, { userBId: userId }],
    },
    include: {
      userA: { include: { profile: true } },
      userB: { include: { profile: true } },
      messages: { orderBy: { sentAt: "desc" }, take: 1 },
      _count: {
        select: {
          messages: {
            where: { senderId: { not: userId }, readAt: null },
          },
        },
      },
    },
  });

  const items = matches.map((m) => {
    const other = m.userAId === userId ? m.userB : m.userA;
    const last = m.messages[0] ?? null;
    return {
      matchId: m.id,
      otherUser: {
        id: other.id,
        name: other.profile?.name ?? "Someone",
        photo: other.profile?.photos[0] ? signMediaUrl(other.profile.photos[0]) : null,
      },
      lastMessage: last
        ? {
            content:
              last.type === "TEXT"
                ? last.content
                : last.type === "VOICE"
                  ? "🎤 Voice message"
                  : "🎬 Video clip",
            type: last.type,
            sentAt: last.sentAt.toISOString(),
            isMine: last.senderId === userId,
          }
        : null,
      unreadCount: m._count.messages,
      matchedAt: m.matchedAt.toISOString(),
    };
  });

  // Most recent activity first (last message, falling back to match time)
  items.sort((a, b) => {
    const tA = a.lastMessage?.sentAt ?? a.matchedAt;
    const tB = b.lastMessage?.sentAt ?? b.matchedAt;
    return tB.localeCompare(tA);
  });

  return items;
}

export async function getTotalUnreadCount(userId: string): Promise<number> {
  return prisma.message.count({
    where: {
      readAt: null,
      senderId: { not: userId },
      match: {
        status: MatchStatus.ACTIVE,
        OR: [{ userAId: userId }, { userBId: userId }],
      },
    },
  });
}
