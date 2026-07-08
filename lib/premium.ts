import { SubscriptionStatus } from "@prisma/client";

type SubscriptionFields = {
  subscriptionStatus: SubscriptionStatus;
  subscriptionExpiresAt: Date | null;
  referralBonusDaysRemaining?: number;
};

/**
 * Whether a user currently has premium access.
 * CANCELLED users keep access until the end of their paid period
 * (subscriptionExpiresAt acts as the grace period end date).
 * Referral bonus days (claimed milestones, ticked down by the daily cron)
 * also grant premium access.
 */
export function isPremium(user: SubscriptionFields): boolean {
  if (user.subscriptionStatus === SubscriptionStatus.PREMIUM) return true;
  if (
    user.subscriptionStatus === SubscriptionStatus.CANCELLED &&
    user.subscriptionExpiresAt &&
    user.subscriptionExpiresAt > new Date()
  ) {
    return true;
  }
  if ((user.referralBonusDaysRemaining ?? 0) > 0) return true;
  return false;
}

export const PREMIUM_BENEFITS = [
  { icon: "♾️", title: "Unlimited swipes", detail: "No more daily limit — swipe as much as you like." },
  { icon: "👀", title: "See who liked you", detail: "View everyone waiting to match and like them back instantly." },
  { icon: "🚀", title: "Daily profile boost", detail: "Jump to the front of the discovery queue for 30 minutes a day." },
] as const;
