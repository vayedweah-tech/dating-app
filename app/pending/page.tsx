import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import Link from "next/link";
import { VerifiedStatus } from "@prisma/client";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { SignOutButton } from "@/components/auth/sign-out-button";

export default async function PendingPage() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) redirect("/login");

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    include: { profile: true },
  });

  if (!user?.profile) redirect("/onboarding");
  if (user.verifiedStatus === VerifiedStatus.VERIFIED) redirect("/discover");

  const isRejected = user.verifiedStatus === VerifiedStatus.REJECTED;

  return (
    <div className="min-h-screen bg-gradient-to-b from-rose-50 to-white flex flex-col">
      <header className="flex items-center justify-between px-4 py-4 max-w-lg mx-auto w-full">
        <h1 className="text-2xl font-bold text-rose-600">Kindred</h1>
        <SignOutButton />
      </header>

      <main className="flex-1 flex flex-col items-center justify-center px-4 max-w-md mx-auto text-center">
        <div className="text-6xl mb-6">{isRejected ? "😔" : "⏳"}</div>
        <h2 className="text-2xl font-bold text-gray-800">
          {isRejected ? "Profile not approved" : "Under review"}
        </h2>
        <p className="text-gray-600 mt-3">
          {isRejected
            ? "Your verification was not approved."
            : "Your profile is being reviewed by our team. This usually takes less than 24 hours."}
        </p>
        {isRejected && user.rejectionReason && (
          <p className="text-sm text-gray-500 mt-2 bg-gray-50 rounded-lg px-4 py-3">
            Reason: {user.rejectionReason}
          </p>
        )}
        {isRejected && (
          <Link
            href="/onboarding"
            className="mt-6 bg-rose-500 text-white font-semibold rounded-xl px-6 py-3 hover:bg-rose-600"
          >
            Update & resubmit
          </Link>
        )}
        {!isRejected && (
          <p className="text-xs text-gray-400 mt-8">
            We&apos;ll let you start swiping once you&apos;re verified.
          </p>
        )}
      </main>
    </div>
  );
}
