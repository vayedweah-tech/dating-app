import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { rateLimit } from "@/lib/rate-limit";
import { requireAuth } from "@/lib/session";

const REPORT_REASONS = [
  "Fake profile",
  "Inappropriate content",
  "Harassment",
  "Spam",
  "Other",
] as const;

const schema = z.object({
  reportedId: z.string(),
  reason: z.enum(REPORT_REASONS),
  detail: z.string().max(200).optional(),
});

export async function POST(request: Request) {
  const session = await requireAuth();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const limit = rateLimit(`report:${session.user.id}`, 10, 60 * 60 * 1000);
  if (!limit.success) {
    return NextResponse.json(
      { error: "Too many reports. Please try again later." },
      { status: 429 }
    );
  }

  const body = await request.json();
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid report" }, { status: 400 });
  }

  const { reportedId, reason, detail } = parsed.data;

  if (reportedId === session.user.id) {
    return NextResponse.json(
      { error: "You cannot report yourself" },
      { status: 400 }
    );
  }

  const reported = await prisma.user.findUnique({ where: { id: reportedId } });
  if (!reported) {
    return NextResponse.json({ error: "User not found" }, { status: 404 });
  }

  const report = await prisma.report.create({
    data: {
      reporterId: session.user.id,
      reportedId,
      reason,
      detail: detail || null,
    },
  });

  return NextResponse.json({ ok: true, reportId: report.id });
}
