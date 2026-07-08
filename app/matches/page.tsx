import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import Link from "next/link";
import { authOptions } from "@/lib/auth";
import { getMatchListForUser, getTotalUnreadCount } from "@/lib/matches";
import { BottomNav } from "@/components/nav/bottom-nav";

export const dynamic = "force-dynamic";

function timeAgo(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return "now";
  if (mins < 60) return `${mins}m`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h`;
  return `${Math.floor(hours / 24)}d`;
}

export default async function MatchesPage() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) redirect("/login");

  const [matches, unreadTotal] = await Promise.all([
    getMatchListForUser(session.user.id),
    getTotalUnreadCount(session.user.id),
  ]);

  return (
    <div className="min-h-screen bg-white pb-20 max-w-lg mx-auto">
      <header className="px-4 py-4 border-b border-gray-100">
        <h1 className="text-xl font-bold text-gray-800">Matches</h1>
      </header>

      {matches.length === 0 ? (
        <div className="text-center py-20 px-4">
          <div className="text-5xl mb-4">💫</div>
          <h2 className="text-lg font-bold text-gray-800">No matches yet</h2>
          <p className="text-gray-500 mt-2 text-sm">
            Keep swiping — your people are out there.
          </p>
          <Link
            href="/discover"
            className="inline-block mt-4 bg-rose-500 text-white font-semibold rounded-xl px-6 py-3"
          >
            Go to Discover
          </Link>
        </div>
      ) : (
        <ul className="divide-y divide-gray-50">
          {matches.map((m) => (
            <li key={m.matchId}>
              <Link
                href={`/chat/${m.matchId}`}
                className="flex items-center gap-3 px-4 py-3 hover:bg-gray-50"
              >
                {m.otherUser.photo ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={m.otherUser.photo}
                    alt={m.otherUser.name}
                    className="w-14 h-14 rounded-full object-cover flex-shrink-0"
                  />
                ) : (
                  <div className="w-14 h-14 rounded-full bg-rose-100 flex-shrink-0" />
                )}
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between">
                    <h3 className="font-semibold text-gray-800 truncate">
                      {m.otherUser.name}
                    </h3>
                    <span className="text-xs text-gray-400 flex-shrink-0 ml-2">
                      {timeAgo(m.lastMessage?.sentAt ?? m.matchedAt)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between mt-0.5">
                    <p
                      className={`text-sm truncate ${
                        m.unreadCount > 0
                          ? "text-gray-800 font-medium"
                          : "text-gray-400"
                      }`}
                    >
                      {m.lastMessage
                        ? `${m.lastMessage.isMine ? "You: " : ""}${m.lastMessage.content}`
                        : "Say hello! 👋"}
                    </p>
                    {m.unreadCount > 0 && (
                      <span className="ml-2 flex-shrink-0 min-w-[20px] h-5 px-1.5 bg-rose-500 text-white text-xs font-bold rounded-full flex items-center justify-center">
                        {m.unreadCount}
                      </span>
                    )}
                  </div>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}

      <BottomNav unreadCount={unreadTotal} />
    </div>
  );
}
