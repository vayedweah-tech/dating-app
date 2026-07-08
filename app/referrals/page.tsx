import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import Link from "next/link";
import { authOptions } from "@/lib/auth";
import { getTotalUnreadCount } from "@/lib/matches";
import { BottomNav } from "@/components/nav/bottom-nav";
import { ReferralsClient } from "@/components/referrals/referrals-client";

export const dynamic = "force-dynamic";

export default async function ReferralsPage() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) redirect("/login");

  const unreadTotal = await getTotalUnreadCount(session.user.id);

  return (
    <div className="min-h-screen bg-white pb-24 max-w-lg mx-auto">
      <header className="flex items-center gap-3 px-4 py-4 border-b border-gray-100">
        <Link href="/settings" className="text-gray-400 text-xl" aria-label="Back">
          ←
        </Link>
        <div>
          <h1 className="text-xl font-bold text-gray-800">Invite friends</h1>
          <p className="text-xs text-gray-400">Earn free Premium for referrals</p>
        </div>
      </header>

      <main className="px-4 py-6">
        <ReferralsClient />
      </main>

      <BottomNav unreadCount={unreadTotal} />
    </div>
  );
}
