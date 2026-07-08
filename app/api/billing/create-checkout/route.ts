import { NextResponse } from "next/server";
import { SubscriptionStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/session";
import { getPremiumPriceId, getStripe, stripeConfigured } from "@/services/stripe";

const STUB_PERIOD_DAYS = 30;

export async function POST() {
  const session = await requireAuth();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
  });
  if (!user) {
    return NextResponse.json({ error: "User not found" }, { status: 404 });
  }

  const appUrl = process.env.NEXTAUTH_URL ?? "http://localhost:3000";

  // Stub mode: activate premium directly so the full flow is testable
  // without a Stripe account. Never runs when a real key is configured.
  if (!stripeConfigured()) {
    console.log(
      `[Stripe STUB] Checkout for user ${user.id} — activating PREMIUM for ${STUB_PERIOD_DAYS} days.`
    );
    await prisma.user.update({
      where: { id: user.id },
      data: {
        subscriptionStatus: SubscriptionStatus.PREMIUM,
        subscriptionExpiresAt: new Date(
          Date.now() + STUB_PERIOD_DAYS * 24 * 60 * 60 * 1000
        ),
        stripeCustomerId: user.stripeCustomerId ?? `stub_cus_${user.id}`,
        // First-ever conversion timestamp (per-day conversion analytics)
        subscriptionStartedAt: user.subscriptionStartedAt ?? new Date(),
      },
    });
    return NextResponse.json({
      url: `${appUrl}/settings/billing?success=1&stub=1`,
      stubbed: true,
    });
  }

  const priceId = getPremiumPriceId();
  if (!priceId) {
    return NextResponse.json(
      { error: "PREMIUM_PRICE_ID is not configured" },
      { status: 500 }
    );
  }

  const stripe = getStripe();

  // Upsert Stripe customer keyed on our user ID
  let customerId = user.stripeCustomerId;
  if (!customerId) {
    const customer = await stripe.customers.create({
      email: user.email ?? undefined,
      phone: user.whatsappNumber,
      metadata: { kindredUserId: user.id },
    });
    customerId = customer.id;
    await prisma.user.update({
      where: { id: user.id },
      data: { stripeCustomerId: customerId },
    });
  }

  const checkout = await stripe.checkout.sessions.create({
    customer: customerId,
    mode: "subscription",
    line_items: [{ price: priceId, quantity: 1 }],
    success_url: `${appUrl}/settings/billing?success=1`,
    cancel_url: `${appUrl}/settings/billing?cancelled=1`,
    metadata: { kindredUserId: user.id },
  });

  return NextResponse.json({ url: checkout.url });
}
