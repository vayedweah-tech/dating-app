import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { GenderPreference, VerifiedStatus } from "@prisma/client";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { OnboardingWizard } from "@/components/onboarding/onboarding-wizard";
import { signMediaUrl, signMediaUrls } from "@/services/cloudinary";

export default async function OnboardingPage() {
  const session = await getServerSession(authOptions);

  if (!session?.user?.id) {
    redirect("/login");
  }

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    include: {
      profile: true,
      interests: { include: { interest: true }, orderBy: { rank: "asc" } },
    },
  });

  if (!user) redirect("/login");

  if (user.verifiedStatus === VerifiedStatus.VERIFIED) {
    redirect("/discover");
  }

  if (
    user.verifiedStatus === VerifiedStatus.PENDING &&
    user.profile?.onboardingStep === 4
  ) {
    redirect("/pending");
  }

  const initial = {
    step: user.profile?.onboardingStep ?? 0,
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
    genderPreferences: (
      user.genderPreferences.length > 0
        ? user.genderPreferences
        : [user.genderPreference]
    ) as GenderPreference[],
    interests: user.interests.map((ui) => ({
      id: ui.interestId,
      name: ui.interest.name,
      category: ui.interest.category,
      rank: ui.rank,
    })),
  };

  return (
    <div className="min-h-screen bg-gradient-to-b from-rose-50 to-white px-4 py-8">
      <div className="max-w-md mx-auto">
        <h1 className="text-2xl font-bold text-rose-600 text-center mb-2">
          Kindred
        </h1>
        <p className="text-center text-gray-500 text-sm mb-6">
          Set up your profile
        </p>
        <div className="bg-white rounded-2xl shadow-lg p-6">
          <OnboardingWizard initial={initial} />
        </div>
      </div>
    </div>
  );
}
