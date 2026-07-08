import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import Link from "next/link";
import { VerifiedStatus } from "@prisma/client";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { SignOutButton } from "@/components/auth/sign-out-button";
import { DiscoverClient } from "@/components/discover/discover-client";
import { BottomNav } from "@/components/nav/bottom-nav";
import { getTotalUnreadCount } from "@/lib/matches";

export const dynamic = "force-dynamic";

export default async function DiscoverPage() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) redirect("/login");

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    include: { profile: true },
  });

  if (!user?.profile) redirect("/onboarding");

  if (user.verifiedStatus === VerifiedStatus.PENDING) redirect("/pending");
  if (user.verifiedStatus === VerifiedStatus.REJECTED) redirect("/pending");
  if (user.verifiedStatus !== VerifiedStatus.VERIFIED) redirect("/onboarding");

  const unreadTotal = await getTotalUnreadCount(session.user.id);

  return (
    <div className="min-h-screen bg-gradient-to-b from-rose-50 to-white pb-20">
      <header className="flex items-center justify-between px-4 py-4 max-w-lg mx-auto">
        <h1 className="text-2xl font-bold text-rose-600">Kindred</h1>
        <div className="flex items-center gap-4">
          {session.user.role === "ADMIN" && (
            <Link href="/admin/verifications" className="text-xs text-rose-600">
              Admin
            </Link>
          )}
          <SignOutButton />
        </div>
      </header>

      <main className="px-4 pb-8 max-w-lg mx-auto">
        <DiscoverClient />
      </main>

      <BottomNav unreadCount={unreadTotal} />
    </div>
  );
}
