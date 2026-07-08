import { NextResponse } from "next/server";
import { assertMatchAccess } from "@/lib/match-service";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/session";
import { signMediaUrl } from "@/services/cloudinary";

export async function GET(
  _request: Request,
  { params }: { params: { matchId: string } }
) {
  const session = await requireAuth();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const access = await assertMatchAccess(params.matchId, session.user.id);
  if (!access) {
    return NextResponse.json({ error: "Match not found" }, { status: 404 });
  }

  const messages = await prisma.message.findMany({
    where: { matchId: params.matchId },
    orderBy: { sentAt: "asc" },
    take: 200,
  });

  const icebreakers = await prisma.icebreaker.findMany({
    where: { matchId: params.matchId },
  });

  return NextResponse.json({
    match: {
      id: access.match.id,
      matchedAt: access.match.matchedAt,
    },
    otherUser: {
      id: access.otherUser.id,
      name: access.otherUser.profile?.name ?? "Someone",
      photo: access.otherUser.profile?.photos[0]
        ? signMediaUrl(access.otherUser.profile.photos[0])
        : null,
    },
    messages: messages.map((m) => ({
      id: m.id,
      matchId: m.matchId,
      senderId: m.senderId,
      // Voice/video content is a Cloudinary URL — sign it for playback
      content: m.type === "TEXT" ? m.content : signMediaUrl(m.content),
      type: m.type,
      sentAt: m.sentAt.toISOString(),
      readAt: m.readAt?.toISOString() ?? null,
    })),
    icebreakers: icebreakers.map((i) => ({
      id: i.id,
      prompt: i.prompt,
      status: i.status,
    })),
  });
}
