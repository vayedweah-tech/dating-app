import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import Link from "next/link";
import { authOptions } from "@/lib/auth";
import { ReportQueue } from "@/components/admin/report-queue";

export default async function AdminReportsPage() {
  const session = await getServerSession(authOptions);

  if (!session?.user?.id || session.user.role !== "ADMIN") {
    redirect("/");
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="bg-white border-b border-gray-200 px-4 py-4">
        <div className="max-w-3xl mx-auto flex items-center justify-between">
          <div>
            <h1 className="text-xl font-bold text-gray-800">Report Queue</h1>
            <p className="text-sm text-gray-500">Moderate reported users</p>
          </div>
          <nav className="flex gap-4 text-sm">
            <Link href="/admin/analytics" className="text-rose-600 hover:underline">
              Analytics
            </Link>
            <Link
              href="/admin/verifications"
              className="text-rose-600 hover:underline"
            >
              Verifications
            </Link>
            <Link href="/discover" className="text-gray-500 hover:underline">
              ← App
            </Link>
          </nav>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-4 py-6">
        <ReportQueue />
      </main>
    </div>
  );
}
