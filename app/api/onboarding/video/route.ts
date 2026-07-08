import { NextResponse } from "next/server";
import { VerifiedStatus } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/session";
import { canonicalMediaUrl } from "@/services/cloudinary";

const schema = z.object({
  videoUrl: z.string().url(),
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
        { error: "Video URL required", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const profile = await prisma.profile.findUnique({
      where: { userId: session.user.id },
    });

    if (!profile || profile.onboardingStep < 3) {
      return NextResponse.json(
        { error: "Complete interests step first" },
        { status: 422 }
      );
    }

    await prisma.$transaction([
      prisma.profile.update({
        where: { userId: session.user.id },
        data: {
          videoVerificationUrl: canonicalMediaUrl(parsed.data.videoUrl),
          onboardingStep: 4,
        },
      }),
      prisma.user.update({
        where: { id: session.user.id },
        data: {
          verifiedStatus: VerifiedStatus.PENDING,
          rejectionReason: null,
        },
      }),
    ]);

    return NextResponse.json({ ok: true, step: 4, verifiedStatus: "PENDING" });
  } catch (error) {
    console.error("[onboarding/video]", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
