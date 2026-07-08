import { NextResponse } from "next/server";
import { VerifiedStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/session";
import { signMediaUrl, signMediaUrls } from "@/services/cloudinary";

export async function GET() {
  const session = await requireAdmin();
  if (!session) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const pending = await prisma.user.findMany({
    where: { verifiedStatus: VerifiedStatus.PENDING },
    include: { profile: true },
    orderBy: { createdAt: "asc" },
  });

  return NextResponse.json({
    users: pending.map((u) => ({
      id: u.id,
      whatsappNumber: u.whatsappNumber,
      email: u.email,
      gender: u.gender,
      createdAt: u.createdAt,
      profile: u.profile
        ? {
            ...u.profile,
            photos: signMediaUrls(u.profile.photos),
            videoVerificationUrl: u.profile.videoVerificationUrl
              ? signMediaUrl(u.profile.videoVerificationUrl)
              : null,
          }
        : null,
    })),
  });
}
