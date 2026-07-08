import { NextResponse } from "next/server";
import { ReportStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/session";
import { signMediaUrl } from "@/services/cloudinary";

export async function GET() {
  const session = await requireAdmin();
  if (!session) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const reports = await prisma.report.findMany({
    where: { status: ReportStatus.PENDING },
    include: {
      reporter: { include: { profile: true } },
      reported: { include: { profile: true } },
    },
    orderBy: { createdAt: "asc" },
  });

  return NextResponse.json({
    reports: reports.map((r) => ({
      id: r.id,
      reason: r.reason,
      detail: r.detail,
      createdAt: r.createdAt.toISOString(),
      reporter: {
        id: r.reporter.id,
        name: r.reporter.profile?.name ?? "Unknown",
        contact: r.reporter.email ?? r.reporter.whatsappNumber,
      },
      reported: {
        id: r.reported.id,
        name: r.reported.profile?.name ?? "Unknown",
        photo: r.reported.profile?.photos[0]
          ? signMediaUrl(r.reported.profile.photos[0])
          : null,
        contact: r.reported.email ?? r.reported.whatsappNumber,
        role: r.reported.role,
        suspendedUntil: r.reported.suspendedUntil?.toISOString() ?? null,
      },
    })),
  });
}
