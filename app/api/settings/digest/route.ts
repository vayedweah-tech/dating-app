import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/session";

const schema = z.object({ enabled: z.boolean() });

/**
 * POST /api/settings/digest — toggles the weekly WhatsApp digest.
 * The same flag also gates the daily retention nudges.
 */
export async function POST(request: Request) {
  const session = await requireAuth();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "enabled (boolean) required" }, { status: 400 });
  }

  await prisma.user.update({
    where: { id: session.user.id },
    data: { weeklyDigestEnabled: parsed.data.enabled },
  });

  return NextResponse.json({ ok: true, enabled: parsed.data.enabled });
}
