import { NextResponse } from "next/server";
import { MessageType } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/session";
import { cloudinaryService } from "@/services/cloudinary";

export async function DELETE() {
  const session = await requireAuth();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const userId = session.user.id;

  const [profile, mediaMessages] = await Promise.all([
    prisma.profile.findUnique({ where: { userId } }),
    prisma.message.findMany({
      where: {
        senderId: userId,
        type: { in: [MessageType.VOICE, MessageType.VIDEO] },
      },
      select: { content: true },
    }),
  ]);

  const mediaUrls = [
    ...(profile?.photos ?? []),
    ...(profile?.videoVerificationUrl ? [profile.videoVerificationUrl] : []),
    ...mediaMessages.map((m) => m.content),
  ];

  // Cascading deletes remove profile, interests, swipes, matches,
  // messages, reports, and compatibility answers tied to this user.
  await prisma.user.delete({ where: { id: userId } });

  // Best-effort media cleanup after the DB deletion succeeds.
  await cloudinaryService.deleteMediaByUrls(mediaUrls);

  return NextResponse.json({ ok: true });
}
