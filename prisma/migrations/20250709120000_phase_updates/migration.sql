-- Phase 2-7 schema updates (subscription, referrals, icebreaker A/B, etc.)

-- CreateEnum
CREATE TYPE "SubscriptionStatus" AS ENUM ('FREE', 'PREMIUM', 'CANCELLED');

-- AlterEnum
ALTER TYPE "UserRole" ADD VALUE 'BANNED';

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "genderPreferences" "GenderPreference"[],
ADD COLUMN     "rejectionReason" TEXT,
ADD COLUMN     "suspendedUntil" TIMESTAMP(3),
ADD COLUMN     "stripeCustomerId" TEXT,
ADD COLUMN     "subscriptionStatus" "SubscriptionStatus" NOT NULL DEFAULT 'FREE',
ADD COLUMN     "subscriptionExpiresAt" TIMESTAMP(3),
ADD COLUMN     "subscriptionStartedAt" TIMESTAMP(3),
ADD COLUMN     "weeklyDigestEnabled" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "referralCode" TEXT,
ADD COLUMN     "referredById" TEXT,
ADD COLUMN     "referralBonusDaysRemaining" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "lastActiveAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- AlterTable
ALTER TABLE "Profile" ADD COLUMN     "name" TEXT,
ADD COLUMN     "onboardingStep" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "boostedUntil" TIMESTAMP(3),
ADD COLUMN     "lastBoostAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "Icebreaker" ADD COLUMN     "variant" TEXT,
ADD COLUMN     "templateId" TEXT,
ADD COLUMN     "tappedAt" TIMESTAMP(3),
ADD COLUMN     "convertedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "Report" ADD COLUMN     "detail" TEXT;

-- CreateTable
CREATE TABLE "IcebreakerTemplate" (
    "id" TEXT NOT NULL,
    "prompt" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "variant" TEXT NOT NULL,
    "impressions" INTEGER NOT NULL DEFAULT 0,
    "taps" INTEGER NOT NULL DEFAULT 0,
    "messagesTriggered" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "IcebreakerTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReferralMilestoneClaim" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "milestone" INTEGER NOT NULL,
    "bonusDays" INTEGER NOT NULL,
    "claimedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReferralMilestoneClaim_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CompatibilityAnswer" (
    "id" TEXT NOT NULL,
    "matchId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "questionId" TEXT NOT NULL,
    "answer" TEXT NOT NULL,

    CONSTRAINT "CompatibilityAnswer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WhatsappHandoff" (
    "id" TEXT NOT NULL,
    "matchId" TEXT NOT NULL,
    "userAConsented" BOOLEAN NOT NULL DEFAULT false,
    "userBConsented" BOOLEAN NOT NULL DEFAULT false,
    "activatedAt" TIMESTAMP(3),

    CONSTRAINT "WhatsappHandoff_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PushSubscription" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "endpoint" TEXT NOT NULL,
    "p256dh" TEXT NOT NULL,
    "auth" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PushSubscription_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_stripeCustomerId_key" ON "User"("stripeCustomerId");

-- CreateIndex
CREATE UNIQUE INDEX "User_referralCode_key" ON "User"("referralCode");

-- CreateIndex
CREATE INDEX "User_referredById_idx" ON "User"("referredById");

-- CreateIndex
CREATE INDEX "Icebreaker_templateId_idx" ON "Icebreaker"("templateId");

-- CreateIndex
CREATE UNIQUE INDEX "IcebreakerTemplate_category_variant_key" ON "IcebreakerTemplate"("category", "variant");

-- CreateIndex
CREATE INDEX "IcebreakerTemplate_category_idx" ON "IcebreakerTemplate"("category");

-- CreateIndex
CREATE UNIQUE INDEX "ReferralMilestoneClaim_userId_milestone_key" ON "ReferralMilestoneClaim"("userId", "milestone");

-- CreateIndex
CREATE INDEX "CompatibilityAnswer_matchId_idx" ON "CompatibilityAnswer"("matchId");

-- CreateIndex
CREATE UNIQUE INDEX "CompatibilityAnswer_matchId_userId_questionId_key" ON "CompatibilityAnswer"("matchId", "userId", "questionId");

-- CreateIndex
CREATE UNIQUE INDEX "WhatsappHandoff_matchId_key" ON "WhatsappHandoff"("matchId");

-- CreateIndex
CREATE UNIQUE INDEX "PushSubscription_endpoint_key" ON "PushSubscription"("endpoint");

-- CreateIndex
CREATE INDEX "PushSubscription_userId_idx" ON "PushSubscription"("userId");

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_referredById_fkey" FOREIGN KEY ("referredById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Icebreaker" ADD CONSTRAINT "Icebreaker_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "IcebreakerTemplate"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReferralMilestoneClaim" ADD CONSTRAINT "ReferralMilestoneClaim_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CompatibilityAnswer" ADD CONSTRAINT "CompatibilityAnswer_matchId_fkey" FOREIGN KEY ("matchId") REFERENCES "Match"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CompatibilityAnswer" ADD CONSTRAINT "CompatibilityAnswer_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WhatsappHandoff" ADD CONSTRAINT "WhatsappHandoff_matchId_fkey" FOREIGN KEY ("matchId") REFERENCES "Match"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PushSubscription" ADD CONSTRAINT "PushSubscription_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
