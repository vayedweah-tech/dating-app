/**
 * One-time Stripe setup for local/test development.
 * Creates the Kindred Premium product + monthly price in your Stripe
 * account (test mode) and prints the PREMIUM_PRICE_ID to put in .env.
 *
 * Run: npx tsx scripts/setup-stripe.ts
 */
import "dotenv/config";
import Stripe from "stripe";

const PREMIUM_PRODUCT_NAME = "Kindred Premium";
const PREMIUM_PRICE_USD_CENTS = 999;

async function main() {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) {
    console.error(
      "STRIPE_SECRET_KEY is not set. Add your test-mode secret key to .env first."
    );
    process.exit(1);
  }
  if (!key.startsWith("sk_test_")) {
    console.warn(
      "⚠️  Warning: key does not look like a TEST key. This phase should stay in test mode."
    );
  }

  const stripe = new Stripe(key);

  // Idempotent: reuse the product if it already exists
  const existing = await stripe.products.search({
    query: `name:"${PREMIUM_PRODUCT_NAME}" AND active:"true"`,
  });

  let product = existing.data[0];
  if (!product) {
    product = await stripe.products.create({
      name: PREMIUM_PRODUCT_NAME,
      description:
        "Unlimited swipes, see who liked you, and a daily profile boost.",
    });
    console.log(`Created product: ${product.id}`);
  } else {
    console.log(`Reusing existing product: ${product.id}`);
  }

  const prices = await stripe.prices.list({ product: product.id, active: true });
  let price = prices.data.find(
    (p) =>
      p.unit_amount === PREMIUM_PRICE_USD_CENTS &&
      p.recurring?.interval === "month"
  );

  if (!price) {
    price = await stripe.prices.create({
      product: product.id,
      unit_amount: PREMIUM_PRICE_USD_CENTS,
      currency: "usd",
      recurring: { interval: "month" },
    });
    console.log(`Created price: ${price.id}`);
  } else {
    console.log(`Reusing existing price: ${price.id}`);
  }

  console.log("\nAdd this to your .env:");
  console.log(`PREMIUM_PRICE_ID="${price.id}"`);
  console.log(
    "\nThen forward webhooks locally with:\n  stripe listen --forward-to localhost:3000/api/webhooks/stripe"
  );
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
