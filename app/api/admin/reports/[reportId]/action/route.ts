import { NextResponse } from "next/server";
import { ReportStatus, UserRole } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/session";
import { whatsappService } from "@/services/whatsapp";

const SUSPENSION_DAYS = 7;

const schema = z.object({
  action: z.enum(["dismiss", "warn", "suspend", "ban"]),
});

export async function POST(
  request: Request,
  { params }: { params: { reportId: string } }
) {
  const session = await requireAdmin();
  if (!session) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = await request.json();
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid action" }, { status: 400 });
  }

  const report = await prisma.report.findUnique({
    where: { id: params.reportId },
    include: { reported: { include: { profile: true } } },
  });

  if (!report || report.status !== ReportStatus.PENDING) {
    return NextResponse.json({ error: "Report not pending" }, { status: 404 });
  }

  const { action } = parsed.data;
  const reported = report.reported;

  switch (action) {
    case "dismiss":
      await prisma.report.update({
        where: { id: report.id },
        data: { status: ReportStatus.REVIEWED },
      });
      break;

    case "warn":
      await prisma.report.update({
        where: { id: report.id },
        data: { status: ReportStatus.ACTIONED },
      });
      await whatsappService.sendNotification({
        type: "moderation_warning",
        recipientPhone: reported.whatsappNumber,
        params: {
          name: reported.profile?.name ?? "there",
          reason: report.reason,
        },
      });
      break;

    case "suspend": {
      const suspendedUntil = new Date(
        Date.now() + SUSPENSION_DAYS * 24 * 60 * 60 * 1000
      );
      await prisma.$transaction([
        prisma.user.update({
          where: { id: reported.id },
          data: { suspendedUntil },
        }),
        prisma.report.update({
          where: { id: report.id },
          data: { status: ReportStatus.ACTIONED },
        }),
      ]);
      break;
    }

    case "ban":
      await prisma.$transaction([
        prisma.user.update({
          where: { id: reported.id },
          data: { role: UserRole.BANNED },
        }),
        prisma.report.update({
          where: { id: report.id },
          data: { status: ReportStatus.ACTIONED },
        }),
      ]);
      break;
  }

  return NextResponse.json({ ok: true, action });
}
