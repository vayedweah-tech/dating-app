import { NextResponse } from "next/server";
import { getMatchListForUser, getTotalUnreadCount } from "@/lib/matches";
import { requireAuth } from "@/lib/session";

export async function GET() {
  const session = await requireAuth();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const [matches, unreadTotal] = await Promise.all([
    getMatchListForUser(session.user.id),
    getTotalUnreadCount(session.user.id),
  ]);

  return NextResponse.json({ matches, unreadTotal });
}
