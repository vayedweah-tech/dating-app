import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { signMediaUrl, signMediaUrls } from "@/services/cloudinary";

export async function GET() {
  const session = await requireAuth();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    include: {
      profile: true,
      interests: { include: { interest: true }, orderBy: { rank: "asc" } },
    },
  });

  if (!user) {
    return NextResponse.json({ error: "User not found" }, { status: 404 });
  }

  const step = user.profile?.onboardingStep ?? 0;

  return NextResponse.json({
    step,
    verifiedStatus: user.verifiedStatus,
    rejectionReason: user.rejectionReason,
    profile: user.profile
      ? {
          name: user.profile.name,
          bio: user.profile.bio,
          city: user.profile.city,
          photos: signMediaUrls(user.profile.photos),
          videoVerificationUrl: user.profile.videoVerificationUrl
            ? signMediaUrl(user.profile.videoVerificationUrl)
            : null,
        }
      : null,
    gender: user.gender,
    genderPreferences: user.genderPreferences.length
      ? user.genderPreferences
      : [user.genderPreference],
    interests: user.interests.map((ui) => ({
      id: ui.interestId,
      name: ui.interest.name,
      category: ui.interest.category,
      rank: ui.rank,
    })),
  });
}
