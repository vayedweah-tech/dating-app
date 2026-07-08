const CATEGORY_TEMPLATES: Record<string, string[]> = {
  Outdoors: [
    "You both love {interest} — what's your favorite spot for it?",
    "You both enjoy {interest} — ever had an adventure go wrong?",
    "You both love {interest} — what got you into it?",
  ],
  Food: [
    "You both love {interest} — what's the best place you've tried?",
    "You both enjoy {interest} — cook at home or eat out?",
    "You both love {interest} — what's your go-to order?",
  ],
  Music: [
    "You both love {interest} — what's on your playlist right now?",
    "You both enjoy {interest} — last live show you went to?",
    "You both love {interest} — what got you into it?",
  ],
  Fitness: [
    "You both love {interest} — morning or evening sessions?",
    "You both enjoy {interest} — what's your favorite part about it?",
    "You both love {interest} — any tips for a beginner?",
  ],
  Arts: [
    "You both love {interest} — what inspires your work?",
    "You both enjoy {interest} — favorite artist or style?",
    "You both love {interest} — how did you get started?",
  ],
  Gaming: [
    "You both love {interest} — co-op or competitive?",
    "You both enjoy {interest} — what's your all-time favorite?",
    "You both love {interest} — PC, console, or mobile?",
  ],
  Travel: [
    "You both love {interest} — dream destination?",
    "You both enjoy {interest} — best trip you've taken?",
    "You both love {interest} — planned itinerary or wing it?",
  ],
  default: [
    "You both love {interest} — what got you into it?",
    "You both enjoy {interest} — what's your favorite thing about it?",
    "You both love {interest} — any recommendations to share?",
  ],
};

function pickRandom<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

export function buildPrompt(interestName: string, category: string): string {
  const templates = CATEGORY_TEMPLATES[category] ?? CATEGORY_TEMPLATES.default;
  const template = pickRandom(templates);
  return template.replace("{interest}", interestName);
}

export async function getSharedInterests(userAId: string, userBId: string) {
  const { prisma } = await import("@/lib/prisma");

  const [aInterests, bInterests] = await Promise.all([
    prisma.userInterest.findMany({
      where: { userId: userAId },
      include: { interest: true },
      orderBy: { rank: "asc" },
    }),
    prisma.userInterest.findMany({
      where: { userId: userBId },
      include: { interest: true },
      orderBy: { rank: "asc" },
    }),
  ]);

  const bIds = new Set(bInterests.map((i) => i.interestId));

  const shared = aInterests
    .filter((i) => bIds.has(i.interestId))
    .sort((a, b) => {
      const rankA = a.rank ?? 99;
      const rankB = b.rank ?? 99;
      return rankA - rankB;
    });

  return shared.map((s) => ({
    name: s.interest.name,
    category: s.interest.category,
  }));
}

/**
 * Generates icebreakers for a new match from IcebreakerTemplate rows.
 * The whole match gets one A/B variant (50/50) so all its chips test the
 * same format; each icebreaker records which template produced it for
 * impression/tap/conversion tracking. Falls back to the legacy hardcoded
 * prompts when no template exists for a category (e.g. unseeded DB).
 */
export async function generateIcebreakersForMatch(
  matchId: string,
  userAId: string,
  userBId: string
) {
  const { prisma } = await import("@/lib/prisma");

  const shared = await getSharedInterests(userAId, userBId);
  const pool = shared.length > 0 ? shared : [{ name: "connecting", category: "default" }];

  const count = Math.min(3, Math.max(2, pool.length));
  const selected = pool.slice(0, count);

  const variant = Math.random() < 0.5 ? "A" : "B";
  const categories = Array.from(new Set(selected.map((s) => s.category)));
  const templates = await prisma.icebreakerTemplate.findMany({
    where: { variant, category: { in: [...categories, "default"] } },
  });
  const byCategory = new Map(templates.map((t) => [t.category, t]));

  const rows = selected.map((s) => {
    const template = byCategory.get(s.category) ?? byCategory.get("default") ?? null;

    let prompt: string;
    if (template) {
      prompt = template.prompt.replace("{interest}", s.name);
    } else if (s.name === "connecting") {
      prompt = "What's something you're excited about this week?";
    } else {
      prompt = buildPrompt(s.name, s.category);
    }

    return { matchId, prompt, variant, templateId: template?.id ?? null };
  });

  await prisma.icebreaker.createMany({ data: rows });

  return rows.map((r) => r.prompt);
}
