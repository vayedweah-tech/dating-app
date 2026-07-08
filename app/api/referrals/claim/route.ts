import { NextResponse } from "next/server";
import { z } from "zod";
import { claimMilestone } from "@/lib/referrals";
import { requireAuth } from "@/lib/session";

const schema = z.object({ milestone: z.number().int().positive() });

/**
 * POST /api/referrals/claim — claims a reached referral milestone and
 * applies the bonus premium days. Idempotent: the unique
 * (userId, milestone) claim row makes double-claims a 409.
 */
export async function POST(request: Request) {
  const session = await requireAuth();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "milestone (number) required" }, { status: 400 });
  }

  const result = await claimMilestone(session.user.id, parsed.data.milestone);
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  return NextResponse.json({ ok: true, bonusDays: result.bonusDays });
}
