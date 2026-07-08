import { NextResponse } from "next/server";
import { runRetentionNudges } from "@/lib/retention";
import { requireAdmin } from "@/lib/session";

/**
 * POST /api/admin/trigger-retention-nudges — admin-only manual run of the
 * daily retention nudges (force mode: bypasses per-user dedupe markers,
 * still respects opt-outs and rule eligibility).
 */
export async function POST() {
  const session = await requireAdmin();
  if (!session) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const result = await runRetentionNudges({ force: true });
  return NextResponse.json(result);
}
