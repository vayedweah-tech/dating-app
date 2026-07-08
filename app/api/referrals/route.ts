import { NextResponse } from "next/server";
import { getReferralStatus } from "@/lib/referrals";
import { requireAuth } from "@/lib/session";

export const dynamic = "force-dynamic";

/** GET /api/referrals — the logged-in user's referral code, link, and progress. */
export async function GET() {
  const session = await requireAuth();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const status = await getReferralStatus(session.user.id);
  return NextResponse.json(status);
}
