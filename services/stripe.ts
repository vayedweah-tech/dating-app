import Stripe from "stripe";

/**
 * Stripe billing service.
 * Runs in stub mode when STRIPE_SECRET_KEY is empty so local dev
 * works without a Stripe account (same pattern as the WhatsApp stub).
 */

let stripeSingleton: Stripe | null = null;

export function stripeConfigured(): boolean {
  return Boolean(process.env.STRIPE_SECRET_KEY);
}

export function getStripe(): Stripe {
  if (!stripeSingleton) {
    stripeSingleton = new Stripe(process.env.STRIPE_SECRET_KEY!);
  }
  return stripeSingleton;
}

export function getPremiumPriceId(): string {
  return process.env.PREMIUM_PRICE_ID ?? "";
}

export const PREMIUM_PRICE_LABEL = "$9.99/mo";
