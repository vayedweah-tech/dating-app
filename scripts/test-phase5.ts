/**
 * Phase 5 end-to-end verification script.
 *
 * Exercises against a running dev server (http://localhost:3000):
 *  1. FREE swipe limit → 429 with SWIPE_LIMIT code, discover reports limitReached
 *  2. Stub Stripe checkout → PREMIUM → limit lifted
 *  3. /likes: FREE gets count only (no photos), respond blocked;
 *     PREMIUM gets full profiles and can like back → match (no swipe credit)
 *  4. Boost: premium-only, once per day, boosted profiles first in discovery
 *  5. Push: subscribe/unsubscribe roundtrip
 *  6. Billing portal + webhook stub responses; CANCELLED grace period logic
 *
 * Run: npx tsx scripts/test-phase5.ts  (dev server must be running)
 */
import "dotenv/config";
import { encode } from "next-auth/jwt";
import {
  Gender,
  GenderPreference,
  PrismaClient,
  SubscriptionStatus,
  SwipeDirection,
  UserRole,
  VerifiedStatus,
} from "@prisma/client";

const prisma = new PrismaClient();
const BASE = "http://localhost:3000";
const SECRET = process.env.NEXTAUTH_SECRET!;
const DUMMY_PREFIX = "phase5-dummy";

let passed = 0;
let failed = 0;

function check(label: string, condition: boolean, extra?: unknown) {
  if (condition) {
    passed++;
    console.log(`  ✅ ${label}`);
  } else {
    failed++;
    console.log(`  ❌ ${label}`, extra !== undefined ? JSON.stringify(extra) : "");
  }
}

async function sessionCookie(user: { id: string; whatsappNumber: string; role: string }) {
  const token = await encode({
    token: {
      id: user.id,
      whatsappNumber: user.whatsappNumber,
      role: user.role,
      verifiedStatus: "VERIFIED",
    },
    secret: SECRET,
  });
  return `next-auth.session-token=${token}`;
}

async function api(cookie: string, method: string, path: string, body?: unknown) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: { cookie, ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  let data: any = null;
  try {
    data = await res.json();
  } catch {
    /* non-JSON */
  }
  return { status: res.status, data };
}

async function cleanupDummies() {
  await prisma.user.deleteMany({
    where: { email: { startsWith: DUMMY_PREFIX } },
  });
}

async function createDummyUser(
  n: number,
  opts: {
    gender: Gender;
    prefs: GenderPreference[];
    lat: number;
    lng: number;
    interests?: { interestId: string }[];
    boostedUntil?: Date;
  }
) {
  return prisma.user.create({
    data: {
      whatsappNumber: `1999000${String(n).padStart(4, "0")}`,
      email: `${DUMMY_PREFIX}-${n}@kindred.dev`,
      dob: new Date("1995-01-01"),
      gender: opts.gender,
      genderPreference: opts.prefs[0],
      genderPreferences: opts.prefs,
      verifiedStatus: VerifiedStatus.VERIFIED,
      profile: {
        create: {
          name: `Dummy ${n}`,
          bio: "Test profile",
          city: "Portland",
          latitude: opts.lat,
          longitude: opts.lng,
          photos: [`https://picsum.photos/seed/dummy${n}/600/800`],
          onboardingStep: 4,
          boostedUntil: opts.boostedUntil ?? null,
        },
      },
      ...(opts.interests?.length
        ? {
            interests: {
              create: opts.interests.map((i) => ({ interestId: i.interestId })),
            },
          }
        : {}),
    },
  });
}

async function main() {
  console.log("=== Phase 5 end-to-end verification ===\n");

  const [jordan, sam] = await Promise.all([
    prisma.user.findUniqueOrThrow({
      where: { email: "jordan@kindred.dev" },
      include: { interests: true },
    }),
    prisma.user.findUniqueOrThrow({ where: { email: "sam@kindred.dev" } }),
  ]);

  // Reset state
  await cleanupDummies();
  await prisma.user.updateMany({
    where: { id: { in: [jordan.id, sam.id] } },
    data: {
      role: UserRole.USER,
      subscriptionStatus: SubscriptionStatus.FREE,
      subscriptionExpiresAt: null,
      stripeCustomerId: null,
      suspendedUntil: null,
      verifiedStatus: VerifiedStatus.VERIFIED,
    },
  });
  await prisma.profile.updateMany({
    where: { userId: { in: [jordan.id, sam.id] } },
    data: { boostedUntil: null, lastBoostAt: null },
  });
  await prisma.swipe.deleteMany({
    where: {
      OR: [
        { swiperId: { in: [jordan.id, sam.id] } },
        { swipedId: { in: [jordan.id, sam.id] } },
      ],
    },
  });
  await prisma.match.deleteMany({
    where: { OR: [{ userAId: { in: [jordan.id, sam.id] } }, { userBId: { in: [jordan.id, sam.id] } }] },
  });
  await prisma.pushSubscription.deleteMany({
    where: { userId: { in: [jordan.id, sam.id] } },
  });

  const jordanCookie = await sessionCookie(jordan);
  const samCookie = await sessionCookie(sam);

  // -- 1. FREE swipe limit
  console.log("1. FREE daily swipe limit");
  // Fill jordan's daily quota with 50 dummy targets (sequential — the
  // local prisma dev server is fragile under parallel writes)
  const fillerUsers = [];
  for (let i = 0; i < 50; i++) {
    fillerUsers.push(
      await createDummyUser(i, {
        gender: Gender.MALE,
        prefs: [GenderPreference.FEMALE],
        lat: 45.5152,
        lng: -122.6784,
      })
    );
  }
  await prisma.swipe.createMany({
    data: fillerUsers.map((u) => ({
      swiperId: jordan.id,
      swipedId: u.id,
      direction: SwipeDirection.PASS,
    })),
  });

  const blocked = await api(jordanCookie, "POST", "/api/swipes", {
    swipedId: sam.id,
    direction: "LIKE",
  });
  check(
    "51st swipe blocked with SWIPE_LIMIT",
    blocked.status === 429 && blocked.data?.code === "SWIPE_LIMIT",
    blocked
  );

  const disc = await api(jordanCookie, "GET", "/api/discover");
  check("discover reports limitReached", disc.data?.limitReached === true, disc.data);

  // -- 2. Upgrade via stub checkout
  console.log("\n2. Stub Stripe checkout → PREMIUM");
  const checkout = await api(jordanCookie, "POST", "/api/billing/create-checkout");
  check("checkout returns redirect URL", checkout.status === 200 && Boolean(checkout.data?.url), checkout);

  const jordanPremium = await prisma.user.findUniqueOrThrow({ where: { id: jordan.id } });
  check(
    "subscriptionStatus = PREMIUM with expiry",
    jordanPremium.subscriptionStatus === SubscriptionStatus.PREMIUM &&
      jordanPremium.subscriptionExpiresAt !== null,
    jordanPremium.subscriptionStatus
  );

  const nowAllowed = await api(jordanCookie, "POST", "/api/swipes", {
    swipedId: sam.id,
    direction: "LIKE",
  });
  check("swipe limit lifted for PREMIUM", nowAllowed.status === 200, nowAllowed);

  const disc2 = await api(jordanCookie, "GET", "/api/discover");
  check("discover shows unlimited (premium=true)", disc2.data?.premium === true && disc2.data?.remaining === null, {
    premium: disc2.data?.premium,
    remaining: disc2.data?.remaining,
  });

  // -- 3. Likes page
  console.log("\n3. /likes — FREE vs PREMIUM");
  const freeLikes = await api(samCookie, "GET", "/api/likes");
  check("FREE: count only, no profiles", freeLikes.data?.premium === false && freeLikes.data?.count >= 1 && freeLikes.data?.profiles === undefined, freeLikes.data);

  const freeRespond = await api(samCookie, "POST", "/api/likes/respond", {
    userId: jordan.id,
    direction: "LIKE",
  });
  check(
    "FREE: respond blocked (PREMIUM_REQUIRED)",
    freeRespond.status === 403 && freeRespond.data?.code === "PREMIUM_REQUIRED",
    freeRespond
  );

  await api(samCookie, "POST", "/api/billing/create-checkout");
  const premLikes = await api(samCookie, "GET", "/api/likes");
  const jordanCard = premLikes.data?.profiles?.find((p: any) => p.userId === jordan.id);
  check(
    "PREMIUM: full profiles with photos",
    premLikes.data?.premium === true && Boolean(jordanCard?.photos?.length),
    premLikes.data
  );

  const likeBack = await api(samCookie, "POST", "/api/likes/respond", {
    userId: jordan.id,
    direction: "LIKE",
  });
  check("like back creates match", likeBack.status === 200 && likeBack.data?.matched === true, likeBack);

  // -- 4. Boost
  console.log("\n4. Profile boost");
  const boost = await api(samCookie, "POST", "/api/profile/boost");
  check(
    "premium boost activates (~30 min)",
    boost.status === 200 &&
      Math.abs(new Date(boost.data?.boostedUntil).getTime() - (Date.now() + 30 * 60 * 1000)) < 60_000,
    boost
  );

  const boostAgain = await api(samCookie, "POST", "/api/profile/boost");
  check("second boost same day rejected", boostAgain.status === 409 || boostAgain.status === 429, boostAgain);

  const freeBoost = await api(jordanCookie, "POST", "/api/profile/boost");
  // jordan is premium now — use a fresh FREE dummy to check the gate
  const freeUser = await createDummyUser(900, {
    gender: Gender.MALE,
    prefs: [GenderPreference.FEMALE],
    lat: 45.5152,
    lng: -122.6784,
  });
  const freeCookie = await sessionCookie(freeUser);
  const gate = await api(freeCookie, "POST", "/api/profile/boost");
  check("FREE user cannot boost", gate.status === 403 && gate.data?.code === "PREMIUM_REQUIRED", gate);
  check("premium jordan can boost too", freeBoost.status === 200, freeBoost);

  // Boosted-first ordering: two fresh candidates for jordan —
  // c1 shares all jordan's interests (high score), c2 none but boosted.
  await prisma.swipe.deleteMany({ where: { swiperId: jordan.id, swipedId: { in: fillerUsers.map((u) => u.id) } } });
  await prisma.user.deleteMany({ where: { id: { in: fillerUsers.map((u) => u.id) } } });

  const c1 = await createDummyUser(901, {
    gender: Gender.MALE,
    prefs: [GenderPreference.FEMALE],
    lat: 45.5152,
    lng: -122.6784,
    interests: jordan.interests.map((i) => ({ interestId: i.interestId })),
  });
  const c2 = await createDummyUser(902, {
    gender: Gender.MALE,
    prefs: [GenderPreference.FEMALE],
    lat: 45.5152,
    lng: -122.6784,
    boostedUntil: new Date(Date.now() + 20 * 60 * 1000),
  });

  const disc3 = await api(jordanCookie, "GET", "/api/discover");
  const ids = (disc3.data?.candidates ?? []).map((c: any) => c.userId);
  const idxBoosted = ids.indexOf(c2.id);
  const idxHighScore = ids.indexOf(c1.id);
  check(
    "boosted profile ranks before higher-scored profile",
    idxBoosted !== -1 && idxHighScore !== -1 && idxBoosted < idxHighScore,
    { idxBoosted, idxHighScore }
  );

  // -- 5. Push subscribe/unsubscribe
  console.log("\n5. Push subscription roundtrip");
  const endpoint = "https://fcm.googleapis.com/fcm/send/phase5-test-endpoint";
  const sub = await api(samCookie, "POST", "/api/push/subscribe", {
    endpoint,
    keys: { p256dh: "test-p256dh-key", auth: "test-auth-key" },
  });
  check("subscribe saves subscription", sub.status === 200, sub);
  const row = await prisma.pushSubscription.findUnique({ where: { endpoint } });
  check("subscription row in DB", row?.userId === sam.id, row);

  const unsub = await api(samCookie, "DELETE", "/api/push/unsubscribe", { endpoint });
  const rowGone = await prisma.pushSubscription.findUnique({ where: { endpoint } });
  check("unsubscribe removes it", unsub.status === 200 && rowGone === null);

  // -- 6. Billing portal + webhook stubs + grace period
  console.log("\n6. Portal, webhook stub, cancellation grace period");
  const portal = await api(samCookie, "GET", "/api/billing/portal");
  check("portal returns URL", portal.status === 200 && Boolean(portal.data?.url), portal);

  const webhook = await fetch(`${BASE}/api/webhooks/stripe`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ type: "test" }),
  });
  const webhookData = await webhook.json();
  check("webhook stub acknowledges without keys", webhook.status === 200 && webhookData?.stubbed === true, webhookData);

  // CANCELLED with future expiry = still premium (grace period)
  await prisma.user.update({
    where: { id: sam.id },
    data: {
      subscriptionStatus: SubscriptionStatus.CANCELLED,
      subscriptionExpiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    },
  });
  const grace = await api(samCookie, "GET", "/api/likes");
  check("CANCELLED + future expiry keeps premium access", grace.data?.premium === true, grace.data);

  await prisma.user.update({
    where: { id: sam.id },
    data: { subscriptionExpiresAt: new Date(Date.now() - 1000) },
  });
  const lapsed = await api(samCookie, "GET", "/api/likes");
  check("CANCELLED + past expiry falls back to FREE", lapsed.data?.premium === false, lapsed.data);

  // -- Cleanup
  await cleanupDummies();
  await prisma.user.updateMany({
    where: { id: { in: [jordan.id, sam.id] } },
    data: {
      subscriptionStatus: SubscriptionStatus.FREE,
      subscriptionExpiresAt: null,
      stripeCustomerId: null,
    },
  });
  await prisma.profile.updateMany({
    where: { userId: { in: [jordan.id, sam.id] } },
    data: { boostedUntil: null, lastBoostAt: null },
  });

  console.log(`\n=== Results: ${passed} passed, ${failed} failed ===`);
  process.exit(failed > 0 ? 1 : 0);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
