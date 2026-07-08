import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import Link from "next/link";
import { authOptions } from "@/lib/auth";
import { getTotalUnreadCount } from "@/lib/matches";
import { isPremium, PREMIUM_BENEFITS } from "@/lib/premium";
import { prisma } from "@/lib/prisma";
import { BottomNav } from "@/components/nav/bottom-nav";
import { BillingClient } from "@/components/billing/billing-client";

export const dynamic = "force-dynamic";

export default async function BillingPage() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) redirect("/login");

  const [user, unreadTotal] = await Promise.all([
    prisma.user.findUnique({ where: { id: session.user.id } }),
    getTotalUnreadCount(session.user.id),
  ]);
  if (!user) redirect("/login");

  const premium = isPremium(user);

  return (
    <div className="min-h-screen bg-white pb-24 max-w-lg mx-auto">
      <header className="flex items-center gap-3 px-4 py-4 border-b border-gray-100">
        <Link href="/settings" className="text-gray-400 text-xl" aria-label="Back">
          ←
        </Link>
        <h1 className="text-xl font-bold text-gray-800">Billing</h1>
      </header>

      <main className="px-4 py-6 space-y-6">
        <BillingClient
          premium={premium}
          status={user.subscriptionStatus}
          expiresAt={user.subscriptionExpiresAt?.toISOString() ?? null}
        />

        {!premium && (
          <section>
            <h2 className="font-semibold text-gray-800 mb-3">
              What you get with Premium
            </h2>
            <ul className="space-y-3">
              {PREMIUM_BENEFITS.map((b) => (
                <li key={b.title} className="flex gap-3 items-start">
                  <span className="text-2xl flex-shrink-0">{b.icon}</span>
                  <div>
                    <p className="font-semibold text-gray-800 text-sm">{b.title}</p>
                    <p className="text-xs text-gray-500">{b.detail}</p>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>

      <BottomNav unreadCount={unreadTotal} />
    </div>
  );
}
