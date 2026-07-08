import { prisma } from "./prisma";

export const REFERRAL_MILESTONES = [
  { count: 3, bonusDays: 7, label: "7 days free Premium" },
  { count: 10, bonusDays: 30, label: "30 days free Premium" },
] as const;

// Unambiguous alphabet (no 0/O/1/I) for codes users read out loud
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const CODE_LENGTH = 8;

function randomCode(): string {
  let code = "";
  for (let i = 0; i < CODE_LENGTH; i++) {
    code += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
  }
  return code;
}

/**
 * Returns the user's referral code, generating one lazily on first access
 * (existing users predate the referralCode column). Retries on the
 * astronomically unlikely unique collision.
 */
export async function getOrCreateReferralCode(userId: string): Promise<string> {
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    select: { referralCode: true },
  });
  if (user.referralCode) return user.referralCode;

  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      const updated = await prisma.user.update({
        where: { id: userId },
        data: { referralCode: randomCode() },
        select: { referralCode: true },
      });
      return updated.referralCode!;
    } catch {
      // unique collision — retry with a new code
    }
  }
  throw new Error("Failed to generate referral code");
}

/**
 * Successful referrals: users who signed up with this user's code AND
 * completed onboarding (all 4 wizard steps).
 */
export async function countSuccessfulReferrals(userId: string): Promise<number> {
  return prisma.user.count({
    where: {
      referredById: userId,
      profile: { onboardingStep: { gte: 4 } },
    },
  });
}

export type ReferralStatus = {
  code: string;
  link: string;
  successfulReferrals: number;
  bonusDaysRemaining: number;
  milestones: {
    count: number;
    bonusDays: number;
    label: string;
    reached: boolean;
    claimed: boolean;
  }[];
  nextMilestone: { count: number; label: string } | null;
};

export async function getReferralStatus(userId: string): Promise<ReferralStatus> {
  const [code, successfulReferrals, claims, user] = await Promise.all([
    getOrCreateReferralCode(userId),
    countSuccessfulReferrals(userId),
    prisma.referralMilestoneClaim.findMany({ where: { userId } }),
    prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { referralBonusDaysRemaining: true },
    }),
  ]);

  const claimedCounts = new Set(claims.map((c) => c.milestone));
  const milestones = REFERRAL_MILESTONES.map((m) => ({
    ...m,
    reached: successfulReferrals >= m.count,
    claimed: claimedCounts.has(m.count),
  }));
  const next = milestones.find((m) => !m.reached) ?? null;

  const appUrl = process.env.NEXTAUTH_URL ?? "https://kindred.app";

  return {
    code,
    link: `${appUrl}/join?ref=${code}`,
    successfulReferrals,
    bonusDaysRemaining: user.referralBonusDaysRemaining,
    milestones,
    nextMilestone: next ? { count: next.count, label: next.label } : null,
  };
}

/**
 * Claims a reached milestone: adds bonus premium days, idempotent via the
 * unique (userId, milestone) constraint on ReferralMilestoneClaim.
 */
export async function claimMilestone(
  userId: string,
  milestoneCount: number
): Promise<{ ok: true; bonusDays: number } | { ok: false; error: string; status: number }> {
  const milestone = REFERRAL_MILESTONES.find((m) => m.count === milestoneCount);
  if (!milestone) {
    return { ok: false, error: "Unknown milestone", status: 400 };
  }

  const referrals = await countSuccessfulReferrals(userId);
  if (referrals < milestone.count) {
    return {
      ok: false,
      error: `You need ${milestone.count} successful referrals (you have ${referrals})`,
      status: 422,
    };
  }

  try {
    await prisma.$transaction([
      prisma.referralMilestoneClaim.create({
        data: { userId, milestone: milestone.count, bonusDays: milestone.bonusDays },
      }),
      prisma.user.update({
        where: { id: userId },
        data: { referralBonusDaysRemaining: { increment: milestone.bonusDays } },
      }),
    ]);
  } catch {
    // unique violation → already claimed
    return { ok: false, error: "Milestone already claimed", status: 409 };
  }

  return { ok: true, bonusDays: milestone.bonusDays };
}
