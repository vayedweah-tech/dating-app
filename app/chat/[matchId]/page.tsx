import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions } from "@/lib/auth";
import { assertMatchAccess } from "@/lib/match-service";
import { isPremium } from "@/lib/premium";
import { prisma } from "@/lib/prisma";
import { ChatClient } from "@/components/chat/chat-client";
import { signMediaUrl } from "@/services/cloudinary";

export default async function ChatPage({
  params,
}: {
  params: { matchId: string };
}) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) redirect("/login");

  const access = await assertMatchAccess(params.matchId, session.user.id);
  if (!access) redirect("/discover");

  const [messages, icebreakers] = await Promise.all([
    prisma.message.findMany({
      where: { matchId: params.matchId },
      orderBy: { sentAt: "asc" },
      take: 200,
    }),
    prisma.icebreaker.findMany({
      where: { matchId: params.matchId },
    }),
  ]);

  return (
    <ChatClient
      matchId={params.matchId}
      currentUserId={session.user.id}
      otherUser={{
        id: access.otherUser.id,
        name: access.otherUser.profile?.name ?? "Someone",
        photo: access.otherUser.profile?.photos[0]
          ? signMediaUrl(access.otherUser.profile.photos[0])
          : null,
      }}
      initialMessages={messages.map((m) => ({
        id: m.id,
        matchId: m.matchId,
        senderId: m.senderId,
        content: m.type === "TEXT" ? m.content : signMediaUrl(m.content),
        type: m.type,
        sentAt: m.sentAt.toISOString(),
        readAt: m.readAt?.toISOString() ?? null,
      }))}
      icebreakers={icebreakers.map((i) => ({
        id: i.id,
        prompt: i.prompt,
        status: i.status,
      }))}
      premiumUserIds={[access.match.userA, access.match.userB]
        .filter((u) => isPremium(u))
        .map((u) => u.id)}
    />
  );
}
