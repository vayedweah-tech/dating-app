import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import Link from "next/link";
import { authOptions } from "@/lib/auth";
import { getTotalUnreadCount } from "@/lib/matches";
import { prisma } from "@/lib/prisma";
import { BottomNav } from "@/components/nav/bottom-nav";
import { SignOutButton } from "@/components/auth/sign-out-button";
import { DeleteAccountSection } from "@/components/settings/delete-account-section";
import { DigestToggle } from "@/components/settings/digest-toggle";
import { NotificationsToggle } from "@/components/settings/notifications-toggle";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) redirect("/login");

  const [unreadTotal, user] = await Promise.all([
    getTotalUnreadCount(session.user.id),
    prisma.user.findUnique({
      where: { id: session.user.id },
      select: { weeklyDigestEnabled: true },
    }),
  ]);

  return (
    <div className="min-h-screen bg-white pb-24 max-w-lg mx-auto">
      <header className="flex items-center gap-3 px-4 py-4 border-b border-gray-100">
        <Link href="/profile/edit" className="text-gray-400 text-xl" aria-label="Back">
          ←
        </Link>
        <h1 className="text-xl font-bold text-gray-800">Settings</h1>
      </header>

      <main className="px-4 py-6 space-y-6">
        <section className="border border-gray-100 rounded-2xl p-4">
          <h2 className="font-semibold text-gray-800">Account</h2>
          <p className="text-sm text-gray-500 mt-1">
            Signed in as {session.user.whatsappNumber ?? session.user.email}
          </p>
          <div className="mt-3">
            <SignOutButton />
          </div>
        </section>

        <Link
          href="/settings/billing"
          className="flex items-center justify-between border border-gray-100 rounded-2xl p-4 hover:bg-gray-50"
        >
          <div>
            <h2 className="font-semibold text-gray-800">⭐ Billing &amp; Premium</h2>
            <p className="text-sm text-gray-500 mt-1">
              Manage your plan and subscription
            </p>
          </div>
          <span className="text-gray-300 text-xl">›</span>
        </Link>

        <Link
          href="/referrals"
          className="flex items-center justify-between border border-gray-100 rounded-2xl p-4 hover:bg-gray-50"
        >
          <div>
            <h2 className="font-semibold text-gray-800">🎁 Invite friends</h2>
            <p className="text-sm text-gray-500 mt-1">
              Share your referral link, earn free Premium
            </p>
          </div>
          <span className="text-gray-300 text-xl">›</span>
        </Link>

        <NotificationsToggle />

        <DigestToggle initialEnabled={user?.weeklyDigestEnabled ?? true} />

        <DeleteAccountSection />
      </main>

      <BottomNav unreadCount={unreadTotal} />
    </div>
  );
}
