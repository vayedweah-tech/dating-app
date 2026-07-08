import { NextResponse } from "next/server";
import { z } from "zod";
import {
  calculateCompatibility,
  COMPATIBILITY_QUESTIONS,
} from "@/lib/compatibility";
import { assertMatchAccess } from "@/lib/match-service";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/session";

const answerSchema = z.object({
  answers: z.record(z.string(), z.string()),
});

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

  const allAnswers = await prisma.compatibilityAnswer.findMany({
    where: { matchId: params.matchId },
  });

  const mine: Record<string, string> = {};
  const theirs: Record<string, string> = {};

  for (const a of allAnswers) {
    if (a.userId === session.user.id) mine[a.questionId] = a.answer;
    else theirs[a.questionId] = a.answer;
  }

  const totalQuestions = COMPATIBILITY_QUESTIONS.length;
  const iAnswered = Object.keys(mine).length >= totalQuestions;
  const theyAnswered = Object.keys(theirs).length >= totalQuestions;
  const bothAnswered = iAnswered && theyAnswered;

  return NextResponse.json({
    questions: COMPATIBILITY_QUESTIONS,
    myAnswers: mine,
    iAnswered,
    theyAnswered,
    // Only reveal the other user's answers once both have finished
    theirAnswers: bothAnswered ? theirs : null,
    compatibility: bothAnswered ? calculateCompatibility(mine, theirs) : null,
  });
}

export async function POST(
  request: Request,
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

  const body = await request.json();
  const parsed = answerSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid answers" }, { status: 400 });
  }

  const validIds = new Set<string>(COMPATIBILITY_QUESTIONS.map((q) => q.id));
  const entries = Object.entries(parsed.data.answers).filter(([id]) =>
    validIds.has(id)
  );

  await prisma.$transaction(
    entries.map(([questionId, answer]) =>
      prisma.compatibilityAnswer.upsert({
        where: {
          matchId_userId_questionId: {
            matchId: params.matchId,
            userId: session.user.id,
            questionId,
          },
        },
        create: {
          matchId: params.matchId,
          userId: session.user.id,
          questionId,
          answer,
        },
        update: { answer },
      })
    )
  );

  return NextResponse.json({ ok: true });
}
