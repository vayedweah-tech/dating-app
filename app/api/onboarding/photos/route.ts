import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/session";
import { canonicalMediaUrls } from "@/services/cloudinary";

const schema = z.object({
  photos: z.array(z.string().url()).min(2).max(6),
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
        { error: "2–6 photos required", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const profile = await prisma.profile.findUnique({
      where: { userId: session.user.id },
    });

    if (!profile || profile.onboardingStep < 1) {
      return NextResponse.json(
        { error: "Complete basic info first" },
        { status: 422 }
      );
    }

    const updated = await prisma.profile.update({
      where: { userId: session.user.id },
      data: {
        photos: canonicalMediaUrls(parsed.data.photos),
        onboardingStep: 2,
      },
    });

    return NextResponse.json({ ok: true, step: updated.onboardingStep });
  } catch (error) {
    console.error("[onboarding/photos]", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
