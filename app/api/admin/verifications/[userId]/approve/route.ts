import { NextResponse } from "next/server";
import { VerifiedStatus } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/session";

const rejectSchema = z.object({
  reason: z.string().max(500).optional(),
});

export async function POST(
  request: Request,
  { params }: { params: { userId: string } }
) {
  const session = await requireAdmin();
  if (!session) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const action = request.url.includes("/approve") ? "approve" : "reject";

  const user = await prisma.user.findUnique({
    where: { id: params.userId },
  });

  if (!user || user.verifiedStatus !== VerifiedStatus.PENDING) {
    return NextResponse.json({ error: "User not pending" }, { status: 404 });
  }

  if (action === "approve") {
    await prisma.user.update({
      where: { id: params.userId },
      data: { verifiedStatus: VerifiedStatus.VERIFIED, rejectionReason: null },
    });
    return NextResponse.json({ ok: true, verifiedStatus: "VERIFIED" });
  }

  const body = await request.json().catch(() => ({}));
  const parsed = rejectSchema.safeParse(body);

  await prisma.user.update({
    where: { id: params.userId },
    data: {
      verifiedStatus: VerifiedStatus.REJECTED,
      rejectionReason: parsed.success ? parsed.data.reason ?? null : null,
    },
  });

  return NextResponse.json({ ok: true, verifiedStatus: "REJECTED" });
}
