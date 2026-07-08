import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import Link from "next/link";
import { authOptions } from "@/lib/auth";
import { getTotalUnreadCount } from "@/lib/matches";
import { isPremium } from "@/lib/premium";
import { prisma } from "@/lib/prisma";
import { BottomNav } from "@/components/nav/bottom-nav";
import { BoostCard } from "@/components/profile/boost-card";
import { ProfileEditClient } from "@/components/profile/profile-edit-client";

export const dynamic = "force-dynamic";

export default async function ProfileEditPage() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) redirect("/login");

  const [user, unreadTotal] = await Promise.all([
    prisma.user.findUnique({
      where: { id: session.user.id },
      include: { profile: true },
    }),
    getTotalUnreadCount(session.user.id),
  ]);
  const premium = user ? isPremium(user) : false;

  return (
    <div className="min-h-screen bg-white pb-24 max-w-lg mx-auto">
      <header className="flex items-center justify-between px-4 py-4 border-b border-gray-100">
        <h1 className="text-xl font-bold text-gray-800">Edit profile</h1>
        <Link href="/settings" className="text-sm text-gray-500 hover:underline">
          ⚙️ Settings
        </Link>
      </header>

      <main className="px-4 py-6 space-y-6">
        {premium && (
          <BoostCard
            initialBoostedUntil={
              user?.profile?.boostedUntil?.toISOString() ?? null
            }
          />
        )}
        <ProfileEditClient />
      </main>

      <BottomNav unreadCount={unreadTotal} />
    </div>
  );
}
