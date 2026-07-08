import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/session";
import { emitToMatch } from "@/lib/socket-emit";
import { sendPushToUser } from "@/services/push";

async function getMatchForUser(matchId: string, userId: string) {
  const match = await prisma.match.findUnique({
    where: { id: matchId },
    include: {
      userA: { include: { profile: true } },
      userB: { include: { profile: true } },
      whatsappHandoff: true,
    },
  });
  if (!match) return null;
  if (match.userAId !== userId && match.userBId !== userId) return null;
  return match;
}

function buildConsentResponse(
  match: NonNullable<Awaited<ReturnType<typeof getMatchForUser>>>,
  userId: string
) {
  const isUserA = match.userAId === userId;
  const handoff = match.whatsappHandoff;
  const myConsent = handoff
    ? isUserA
      ? handoff.userAConsented
      : handoff.userBConsented
    : false;
  const theirConsent = handoff
    ? isUserA
      ? handoff.userBConsented
      : handoff.userAConsented
    : false;

  const activated =
    match.status === "ACTIVE" && Boolean(handoff?.activatedAt);

  const otherUser = isUserA ? match.userB : match.userA;

  return {
    myConsent,
    theirConsent,
    activated,
    // Privacy rule: phone number is only exposed once BOTH users consented
    // (activatedAt set) and the match is still active.
    whatsappNumber: activated ? otherUser.whatsappNumber : null,
    otherName: otherUser.profile?.name ?? "your match",
  };
}

export async function GET(
  _request: Request,
  { params }: { params: { matchId: string } }
) {
  const session = await requireAuth();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const match = await getMatchForUser(params.matchId, session.user.id);
  if (!match) {
    return NextResponse.json({ error: "Match not found" }, { status: 404 });
  }

  return NextResponse.json(buildConsentResponse(match, session.user.id));
}

export async function POST(
  _request: Request,
  { params }: { params: { matchId: string } }
) {
  const session = await requireAuth();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const match = await getMatchForUser(params.matchId, session.user.id);
  if (!match) {
    return NextResponse.json({ error: "Match not found" }, { status: 404 });
  }

  if (match.status !== "ACTIVE") {
    return NextResponse.json({ error: "Match is not active" }, { status: 409 });
  }

  const isUserA = match.userAId === session.user.id;
  const consentField = isUserA ? "userAConsented" : "userBConsented";

  let handoff = await prisma.whatsappHandoff.upsert({
    where: { matchId: match.id },
    create: { matchId: match.id, [consentField]: true },
    update: { [consentField]: true },
  });

  const bothConsented = handoff.userAConsented && handoff.userBConsented;

  if (bothConsented && !handoff.activatedAt) {
    handoff = await prisma.whatsappHandoff.update({
      where: { matchId: match.id },
      data: { activatedAt: new Date() },
    });
  }

  if (bothConsented) {
    await emitToMatch(match.id, "handoff:both_consented", {
      matchId: match.id,
    });
    await Promise.all(
      [match.userAId, match.userBId].map((uid) =>
        sendPushToUser(uid, {
          title: "WhatsApp connected 💬",
          body: "You both agreed — continue your chat on WhatsApp!",
          url: `/chat/${match.id}`,
        })
      )
    );
  } else {
    await emitToMatch(match.id, "handoff:consented", {
      matchId: match.id,
      userId: session.user.id,
    });
  }

  const refreshed = await getMatchForUser(params.matchId, session.user.id);
  return NextResponse.json(buildConsentResponse(refreshed!, session.user.id));
}
