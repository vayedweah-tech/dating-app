import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { VerifiedStatus } from "@prisma/client";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export default async function HomePage() {
  const session = await getServerSession(authOptions);

  if (!session?.user?.id) {
    redirect("/login");
  }

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    include: { profile: true },
  });

  if (!user?.profile || user.profile.onboardingStep < 4) {
    redirect("/onboarding");
  }

  if (user.verifiedStatus === VerifiedStatus.PENDING) {
    redirect("/pending");
  }

  if (user.verifiedStatus === VerifiedStatus.REJECTED) {
    redirect("/pending");
  }

  if (user.verifiedStatus === VerifiedStatus.VERIFIED) {
    redirect("/discover");
  }

  redirect("/onboarding");
}
