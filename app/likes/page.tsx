import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions } from "@/lib/auth";
import { getTotalUnreadCount } from "@/lib/matches";
import { BottomNav } from "@/components/nav/bottom-nav";
import { LikesClient } from "@/components/likes/likes-client";

export const dynamic = "force-dynamic";

export default async function LikesPage() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) redirect("/login");

  const unreadTotal = await getTotalUnreadCount(session.user.id);

  return (
    <div className="min-h-screen bg-white pb-24 max-w-lg mx-auto">
      <header className="px-4 py-4 border-b border-gray-100">
        <h1 className="text-xl font-bold text-gray-800">Likes</h1>
      </header>

      <main className="py-2">
        <LikesClient />
      </main>

      <BottomNav unreadCount={unreadTotal} />
    </div>
  );
}
