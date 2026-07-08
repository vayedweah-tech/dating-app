import { NextResponse } from "next/server";
import { runWeeklyDigest } from "@/lib/digest";
import { requireAdmin } from "@/lib/session";

/**
 * POST /api/admin/trigger-digest — admin-only manual run of the weekly
 * digest (force mode: bypasses the Sunday-10AM window and weekly dedupe,
 * still respects opt-outs and eligibility). For testing template wiring.
 */
export async function POST() {
  const session = await requireAdmin();
  if (!session) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const result = await runWeeklyDigest({ force: true });
  return NextResponse.json(result);
}
