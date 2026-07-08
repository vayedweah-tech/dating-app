import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/session";

const schema = z.object({
  interests: z
    .array(
      z.object({
        interestId: z.string(),
        rank: z.number().int().min(1).max(3).nullable(),
      })
    )
    .min(3),
});

export async function POST(request: Request) {
  const session = await requireAuth();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await request.json();
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "At least 3 interests required", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const profile = await prisma.profile.findUnique({
      where: { userId: session.user.id },
    });

    if (!profile || profile.onboardingStep < 2) {
      return NextResponse.json(
        { error: "Complete photos step first" },
        { status: 422 }
      );
    }

    const ranked = parsed.data.interests.filter((i) => i.rank !== null);
    const ranks = ranked.map((i) => i.rank);
    if (new Set(ranks).size !== ranks.length) {
      return NextResponse.json(
        { error: "Top 3 ranks must be unique" },
        { status: 400 }
      );
    }

    await prisma.$transaction([
      prisma.userInterest.deleteMany({ where: { userId: session.user.id } }),
      ...parsed.data.interests.map((i) =>
        prisma.userInterest.create({
          data: {
            userId: session.user.id,
            interestId: i.interestId,
            rank: i.rank,
          },
        })
      ),
      prisma.profile.update({
        where: { userId: session.user.id },
        data: { onboardingStep: 3 },
      }),
    ]);

    return NextResponse.json({ ok: true, step: 3 });
  } catch (error) {
    console.error("[onboarding/interests]", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
