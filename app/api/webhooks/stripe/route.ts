import { NextResponse } from "next/server";
import type Stripe from "stripe";
import { SubscriptionStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getStripe, stripeConfigured } from "@/services/stripe";

export const dynamic = "force-dynamic";

/**
 * Handles current_period_end living either on the subscription (older API
 * versions) or on the subscription item (2025+ "Basil" API versions).
 */
function periodEnd(subscription: Stripe.Subscription): Date | null {
  const raw =
    (subscription as unknown as { current_period_end?: number })
      .current_period_end ?? subscription.items?.data[0]?.current_period_end;
  return raw ? new Date(raw * 1000) : null;
}

async function syncSubscription(subscription: Stripe.Subscription) {
  const customerId =
    typeof subscription.customer === "string"
      ? subscription.customer
      : subscription.customer.id;

  const user = await prisma.user.findUnique({
    where: { stripeCustomerId: customerId },
  });
  if (!user) {
    console.warn(`[Stripe webhook] No user for customer ${customerId}`);
    return;
  }

  const active =
    subscription.status === "active" || subscription.status === "trialing";

  await prisma.user.update({
    where: { id: user.id },
    data: {
      subscriptionStatus: active
        ? SubscriptionStatus.PREMIUM
        : SubscriptionStatus.CANCELLED,
      // On cancellation this becomes the grace period end date.
      subscriptionExpiresAt: periodEnd(subscription),
      // First-ever conversion timestamp (per-day conversion analytics)
      ...(active && !user.subscriptionStartedAt
        ? { subscriptionStartedAt: new Date() }
        : {}),
    },
  });
}

export async function POST(request: Request) {
  if (!stripeConfigured() || !process.env.STRIPE_WEBHOOK_SECRET) {
    console.log("[Stripe STUB] Webhook received but Stripe is not configured.");
    return NextResponse.json({ received: true, stubbed: true });
  }

  const stripe = getStripe();
  const signature = request.headers.get("stripe-signature");
  if (!signature) {
    return NextResponse.json({ error: "Missing signature" }, { status: 400 });
  }

  const rawBody = await request.text();

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(
      rawBody,
      signature,
      process.env.STRIPE_WEBHOOK_SECRET
    );
  } catch (error) {
    console.warn("[Stripe webhook] Invalid signature:", error);
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }

  switch (event.type) {
    case "checkout.session.completed": {
      const checkoutSession = event.data.object as Stripe.Checkout.Session;
      if (checkoutSession.mode !== "subscription" || !checkoutSession.subscription) {
        break;
      }
      const subscription = await stripe.subscriptions.retrieve(
        typeof checkoutSession.subscription === "string"
          ? checkoutSession.subscription
          : checkoutSession.subscription.id
      );
      await syncSubscription(subscription);
      break;
    }

    case "customer.subscription.updated":
    case "customer.subscription.deleted": {
      await syncSubscription(event.data.object as Stripe.Subscription);
      break;
    }

    default:
      break;
  }

  return NextResponse.json({ received: true });
}
