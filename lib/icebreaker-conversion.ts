import type { PrismaClient } from "@prisma/client";

const CONVERSION_MESSAGE_COUNT = 3;

/**
 * A/B conversion check, called after each message is stored: if the match
 * has a tapped-but-unconverted icebreaker and at least 3 messages were sent
 * after the tap, the template's messagesTriggered counter increments (proxy
 * for "the icebreaker sparked a real conversation"). Runs at most one cheap
 * findFirst per message; the heavier count only when a candidate exists.
 */
export async function checkIcebreakerConversion(
  prisma: PrismaClient,
  matchId: string
): Promise<void> {
  try {
    const candidate = await prisma.icebreaker.findFirst({
      where: {
        matchId,
        tappedAt: { not: null },
        convertedAt: null,
        templateId: { not: null },
      },
    });
    if (!candidate?.tappedAt || !candidate.templateId) return;

    const messagesAfterTap = await prisma.message.count({
      where: { matchId, sentAt: { gt: candidate.tappedAt } },
    });
    if (messagesAfterTap < CONVERSION_MESSAGE_COUNT) return;

    // Conditional update guards against concurrent checks (messages can be
    // processed in parallel) double-counting the same conversion
    const claimed = await prisma.icebreaker.updateMany({
      where: { id: candidate.id, convertedAt: null },
      data: { convertedAt: new Date() },
    });
    if (claimed.count === 0) return;

    await prisma.icebreakerTemplate.update({
      where: { id: candidate.templateId },
      data: { messagesTriggered: { increment: 1 } },
    });
  } catch (error) {
    console.warn("[icebreaker-conversion] check failed:", error);
  }
}
