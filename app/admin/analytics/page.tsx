import Link from "next/link";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/session";
import { AnalyticsClient } from "@/components/admin/analytics-client";

export const dynamic = "force-dynamic";

export default async function AdminAnalyticsPage() {
  const session = await requireAdmin();
  if (!session) redirect("/");

  return (
    <div className="min-h-screen bg-white max-w-5xl mx-auto pb-16">
      <header className="flex items-center justify-between px-6 py-5 border-b border-gray-100">
        <div>
          <h1 className="text-2xl font-bold text-gray-800">Analytics</h1>
          <p className="text-sm text-gray-500">Growth, engagement, and A/B results</p>
        </div>
        <nav className="flex gap-4 text-sm">
          <Link href="/admin/verifications" className="text-gray-500 hover:text-rose-600">
            Verifications
          </Link>
          <Link href="/admin/reports" className="text-gray-500 hover:text-rose-600">
            Reports
          </Link>
        </nav>
      </header>

      <main className="px-6 py-6">
        <AnalyticsClient />
      </main>
    </div>
  );
}
