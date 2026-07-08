/**
 * Phase 7 end-to-end verification script.
 *
 * Requires: dev server running (npm run dev) and Redis at REDIS_URL.
 *
 *  1. /api/admin/analytics returns every dashboard section with data
 *     (CSV export is client-side generation from these same rows)
 *  2. Icebreaker A/B: matches get variants, impression/tap tracked,
 *     3 messages after a tap → messagesTriggered increments in DB
 *  3. POST /api/admin/trigger-digest → eligible users sent, opted-out skipped
 *  4. Referral flow: signup with code → count increments → claim at 3 →
 *     7 bonus days → premium gate unlocks; double-claim rejected
 *  5. POST /api/admin/trigger-retention-nudges → all three nudge types fire
 *     for eligible users, opted-out users skipped
 *
 * Run: npx tsx scripts/test-phase7.ts
 */
import "dotenv/config";
import Redis from "ioredis";
import { io as ioClient, type Socket } from "socket.io-client";
import { encode } from "next-auth/jwt";
import {
  Gender,
  GenderPreference,
  MatchStatus,
  PrismaClient,
  SubscriptionStatus,
  SwipeDirection,
  VerifiedStatus,
} from "@prisma/client";

const prisma = new PrismaClient();
const redis = new Redis(process.env.REDIS_URL ?? "redis://localhost:6379");
const BASE = "http://localhost:3000";
const SOCKET_URL = "http://localhost:3001";
const SECRET = process.env.NEXTAUTH_SECRET!;
const DUMMY_PREFIX = "phase7-dummy";
const DUMMY_PHONE_PREFIX = "1997000";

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

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function sessionCookie(user: { id: string; whatsappNumber: string; role?: string }) {
  const token = await encode({
    token: {
      id: user.id,
      whatsappNumber: user.whatsappNumber,
      role: user.role ?? "USER",
      verifiedStatus: "VERIFIED",
    },
    secret: SECRET,
  });
  return `next-auth.session-token=${token}`;
}

/**
 * API helper with retry: the local `prisma dev` proxy sporadically refuses
 * connections under burst load, surfacing as 500s that would poison whole
 * test sections. Retries up to 3x on 5xx before reporting the result.
 */
async function api(cookie: string, method: string, path: string, body?: unknown) {
  let status = 0;
  let data: any = null;
  for (let attempt = 0; attempt < 4; attempt++) {
    if (attempt > 0) await sleep(1500);
    const res = await fetch(`${BASE}${path}`, {
      method,
      headers: { cookie, ...(body ? { "Content-Type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    status = res.status;
    data = null;
    try {
      data = await res.json();
    } catch {
      /* non-JSON */
    }
    if (status < 500) break;
  }
  return { status, data };
}

let userCounter = 0;
async function createDummyUser(opts: {
  gender: Gender;
  prefs: GenderPreference[];
  digestEnabled?: boolean;
  lastActiveAt?: Date;
  subscription?: SubscriptionStatus;
  interestId?: string;
}) {
  const n = userCounter++;
  return prisma.user.create({
    data: {
      whatsappNumber: `${DUMMY_PHONE_PREFIX}${String(n).padStart(4, "0")}`,
      email: `${DUMMY_PREFIX}-${n}@kindred.dev`,
      dob: new Date("1995-01-01"),
      gender: opts.gender,
      genderPreference: opts.prefs[0],
      genderPreferences: opts.prefs,
      verifiedStatus: VerifiedStatus.VERIFIED,
      weeklyDigestEnabled: opts.digestEnabled ?? true,
      lastActiveAt: opts.lastActiveAt ?? new Date(),
      subscriptionStatus: opts.subscription ?? SubscriptionStatus.FREE,
      profile: {
        create: {
          name: `P7 Dummy ${n}`,
          bio: "Test profile",
          city: "Portland",
          latitude: 45.5152,
          longitude: -122.6784,
          photos: [`https://picsum.photos/seed/p7-${n}/600/800`],
          onboardingStep: 4,
        },
      },
      ...(opts.interestId
        ? { interests: { create: { interestId: opts.interestId, rank: 1 } } }
        : {}),
    },
  });
}

function connectSocket(token: string): Promise<Socket> {
  return new Promise((resolve, reject) => {
    const socket = ioClient(SOCKET_URL, { auth: { token }, transports: ["websocket"] });
    socket.on("connect", () => resolve(socket));
    socket.on("connect_error", reject);
    setTimeout(() => reject(new Error("socket connect timeout")), 5000);
  });
}

async function socketToken(userId: string, whatsappNumber: string) {
  return encode({
    token: { id: userId, whatsappNumber, role: "USER", verifiedStatus: "VERIFIED" },
    secret: SECRET,
  });
}

async function adminCookie() {
  const admin = await prisma.user.findUniqueOrThrow({
    where: { whatsappNumber: "15550000001" },
  });
  return sessionCookie({ ...admin, role: "ADMIN" });
}

async function cleanupDummies() {
  await prisma.user.deleteMany({
    where: {
      OR: [
        { email: { startsWith: DUMMY_PREFIX } },
        { whatsappNumber: { startsWith: DUMMY_PHONE_PREFIX } },
        { whatsappNumber: { startsWith: "19960001" } }, // referral signups
      ],
    },
  });
  for (const pattern of ["ib_imp:*", "digest_sent:*", "nudge_sent:*", "wa_msg_notif:*", "wa_cooldown:*"]) {
    const keys = await redis.keys(pattern);
    if (keys.length) await redis.del(...keys);
  }
}

/** Creates a mutual-like match through the real swipe API. */
async function createMatchViaApi(userA: any, userB: any): Promise<string | null> {
  const cookieA = await sessionCookie(userA);
  const cookieB = await sessionCookie(userB);
  await api(cookieA, "POST", "/api/swipes", { swipedId: userB.id, direction: "LIKE" });
  const res = await api(cookieB, "POST", "/api/swipes", { swipedId: userA.id, direction: "LIKE" });
  return res.data?.match?.id ?? res.data?.matchId ?? null;
}

// ── 1. Analytics dashboard API ──────────────────────────────────────────
async function testAnalytics() {
  console.log("\n[1] Admin analytics API");

  const cookie = await adminCookie();
  const { status, data } = await api(cookie, "GET", "/api/admin/analytics?range=30d");

  check("GET /api/admin/analytics returns 200", status === 200, data);
  check("signupsPerDay is a zero-filled day series", Array.isArray(data?.signupsPerDay) && data.signupsPerDay.length >= 30);
  check(
    "funnel has 4 stages with drop-off %",
    data?.funnel?.length === 4 &&
      data.funnel.every((s: any) => typeof s.count === "number" && typeof s.dropOffPct === "number")
  );
  check("swipesPerDay has swipes+likes", data?.swipesPerDay?.every((d: any) => "swipes" in d && "likes" in d));
  check("like/match rates present", typeof data?.likeRatePct === "number" && typeof data?.matchRatePct === "number");
  check(
    "messagesPerDay split by type",
    data?.messagesPerDay?.every((d: any) => "text" in d && "voice" in d && "video" in d)
  );
  check(
    "premium block: conversions/day, active count, churn",
    Array.isArray(data?.premium?.conversionsPerDay) &&
      typeof data?.premium?.activePremium === "number" &&
      typeof data?.premium?.churnRatePct === "number"
  );
  check("handoff activation rate present", typeof data?.handoff?.activationRatePct === "number");
  check(
    "top interests: 3 lists, ≤10 rows each",
    [data?.topInterests?.mostSelected, data?.topInterests?.highestMatchRate, data?.topInterests?.highestMessageRate].every(
      (l: any) => Array.isArray(l) && l.length <= 10
    ) && data.topInterests.mostSelected.length > 0
  );
  check(
    "icebreaker A/B table has seeded variants with rates",
    Array.isArray(data?.icebreakers) &&
      data.icebreakers.length >= 16 &&
      data.icebreakers.every((r: any) => ["A", "B"].includes(r.variant) && "tapRatePct" in r && "conversionRatePct" in r)
  );

  // Non-admins are locked out
  const user = await createDummyUser({ gender: Gender.FEMALE, prefs: [GenderPreference.MALE] });
  const userRes = await api(await sessionCookie(user), "GET", "/api/admin/analytics");
  check("Non-admin gets 403", userRes.status === 403, userRes.status);
}

// ── 2. Icebreaker A/B tracking ──────────────────────────────────────────
async function testIcebreakerAb() {
  console.log("\n[2] Icebreaker A/B: variants, impression, tap, conversion");

  const hiking = await prisma.interest.findUniqueOrThrow({ where: { name: "Hiking" } });

  // Two matches → variants assigned randomly per match
  const pairs: { matchId: string; userA: any; userB: any }[] = [];
  for (let i = 0; i < 2; i++) {
    const a = await createDummyUser({ gender: Gender.FEMALE, prefs: [GenderPreference.MALE], interestId: hiking.id });
    const b = await createDummyUser({ gender: Gender.MALE, prefs: [GenderPreference.FEMALE], interestId: hiking.id });
    const matchId = await createMatchViaApi(a, b);
    if (matchId) pairs.push({ matchId, userA: a, userB: b });
  }
  check("Two matches created via mutual likes", pairs.length === 2);

  const icebreakers = await prisma.icebreaker.findMany({
    where: { matchId: { in: pairs.map((p) => p.matchId) } },
    include: { template: true },
  });
  check(
    "Icebreakers carry variant A or B + template link",
    icebreakers.length > 0 && icebreakers.every((i) => ["A", "B"].includes(i.variant ?? "") && i.templateId),
    icebreakers.map((i) => ({ v: i.variant, t: Boolean(i.templateId) }))
  );
  const perMatchVariants = pairs.map((p) =>
    Array.from(new Set(icebreakers.filter((i) => i.matchId === p.matchId).map((i) => i.variant)))
  );
  check("Each match uses a single variant for all its chips", perMatchVariants.every((v) => v.length === 1), perMatchVariants);

  // Impression tracking (deduped per user+match)
  const target = pairs[0];
  const targetIb = icebreakers.find((i) => i.matchId === target.matchId)!;
  const templateBefore = await prisma.icebreakerTemplate.findUniqueOrThrow({ where: { id: targetIb.templateId! } });

  const cookieA = await sessionCookie(target.userA);
  const imp1 = await api(cookieA, "POST", "/api/analytics/icebreaker/impression", { matchId: target.matchId });
  const imp2 = await api(cookieA, "POST", "/api/analytics/icebreaker/impression", { matchId: target.matchId });
  const templateAfterImp = await prisma.icebreakerTemplate.findUniqueOrThrow({ where: { id: targetIb.templateId! } });
  check(
    "Impression increments template.impressions once (2nd call deduped)",
    imp1.status === 200 &&
      imp2.data?.deduped === true &&
      templateAfterImp.impressions === templateBefore.impressions + 1,
    { before: templateBefore.impressions, after: templateAfterImp.impressions }
  );

  // Tap tracking
  const tap1 = await api(cookieA, "POST", "/api/analytics/icebreaker/tap", { icebreakerId: targetIb.id });
  const tap2 = await api(cookieA, "POST", "/api/analytics/icebreaker/tap", { icebreakerId: targetIb.id });
  const templateAfterTap = await prisma.icebreakerTemplate.findUniqueOrThrow({ where: { id: targetIb.templateId! } });
  const ibAfterTap = await prisma.icebreaker.findUniqueOrThrow({ where: { id: targetIb.id } });
  check(
    "Tap sets tappedAt + increments taps once",
    tap1.status === 200 &&
      tap2.data?.deduped === true &&
      ibAfterTap.tappedAt !== null &&
      templateAfterTap.taps === templateBefore.taps + 1,
    { taps: templateAfterTap.taps }
  );

  // Conversion: 3 messages after the tap → messagesTriggered increments
  const socketA = await connectSocket(await socketToken(target.userA.id, target.userA.whatsappNumber));
  // join_match hits the DB asynchronously; re-emit if membership doesn't land
  let inRoom = 0;
  for (let attempt = 0; attempt < 3 && inRoom !== 1; attempt++) {
    socketA.emit("join_match", { matchId: target.matchId });
    for (let i = 0; i < 12 && inRoom !== 1; i++) {
      await sleep(250);
      inRoom = await redis.hexists("presence:match_rooms", `${target.matchId}:${target.userA.id}`);
    }
  }
  // Send each message and wait for its broadcast echo (retry on DB hiccups)
  for (let i = 1; i <= 3; i++) {
    let delivered = false;
    for (let attempt = 0; attempt < 3 && !delivered; attempt++) {
      const echo = new Promise<any>((resolve) => socketA.once("message_new", resolve));
      socketA.emit("send_message", { matchId: target.matchId, content: `Conversion msg ${i}`, type: "TEXT" });
      const msg = await Promise.race([echo, sleep(3000)]);
      delivered = Boolean(msg?.id);
    }
    if (!delivered) console.log(`    ⚠ message ${i} not confirmed after retries`);
  }
  let converted = null;
  for (let i = 0; i < 20 && !converted?.convertedAt; i++) {
    await sleep(300);
    converted = await prisma.icebreaker.findUnique({ where: { id: targetIb.id } });
  }
  socketA.disconnect();
  const templateFinal = await prisma.icebreakerTemplate.findUniqueOrThrow({ where: { id: targetIb.templateId! } });
  check("3 messages after tap → convertedAt set", converted?.convertedAt != null);
  check(
    "template.messagesTriggered incremented in DB",
    templateFinal.messagesTriggered === templateBefore.messagesTriggered + 1,
    { before: templateBefore.messagesTriggered, after: templateFinal.messagesTriggered }
  );
}

// ── 3. Weekly digest trigger ────────────────────────────────────────────
async function testDigest() {
  console.log("\n[3] Weekly digest (admin trigger, force mode)");

  const hiking = await prisma.interest.findUniqueOrThrow({ where: { name: "Hiking" } });

  // Eligible: verified + whatsapp + new match this week
  const eligible = await createDummyUser({ gender: Gender.FEMALE, prefs: [GenderPreference.MALE], interestId: hiking.id });
  const partner = await createDummyUser({ gender: Gender.MALE, prefs: [GenderPreference.FEMALE], interestId: hiking.id });
  await prisma.match.create({
    data: { userAId: eligible.id, userBId: partner.id, status: MatchStatus.ACTIVE },
  });

  // Opted out but otherwise identical
  const optedOut = await createDummyUser({
    gender: Gender.FEMALE,
    prefs: [GenderPreference.MALE],
    digestEnabled: false,
  });
  const partner2 = await createDummyUser({ gender: Gender.MALE, prefs: [GenderPreference.FEMALE] });
  await prisma.match.create({
    data: { userAId: optedOut.id, userBId: partner2.id, status: MatchStatus.ACTIVE },
  });

  // "Active" user: got a message notification in the last 24h
  const active = await createDummyUser({ gender: Gender.FEMALE, prefs: [GenderPreference.MALE] });
  const partner3 = await createDummyUser({ gender: Gender.MALE, prefs: [GenderPreference.FEMALE] });
  await prisma.match.create({
    data: { userAId: active.id, userBId: partner3.id, status: MatchStatus.ACTIVE },
  });
  await redis.set(`wa_msg_notif:${active.id}`, Date.now().toString(), "EX", 3600);

  const cookie = await adminCookie();
  const { status, data } = await api(cookie, "POST", "/api/admin/trigger-digest");

  check("POST /api/admin/trigger-digest returns 200", status === 200, data);
  check("Eligible user with new match received digest", data?.sent?.includes(eligible.id), data?.sent?.length);
  check(
    "Opted-out user skipped with reason opted_out",
    data?.skipped?.some((s: any) => s.userId === optedOut.id && s.reason === "opted_out")
  );
  check(
    "Recently-notified user skipped (24h message cooldown)",
    data?.skipped?.some((s: any) => s.userId === active.id && s.reason === "recent_message_notification")
  );

  // Non-admin cannot trigger
  const userRes = await api(await sessionCookie(eligible), "POST", "/api/admin/trigger-digest");
  check("Non-admin gets 403", userRes.status === 403, userRes.status);
}

// ── 4. Referral flow ────────────────────────────────────────────────────
async function testReferrals() {
  console.log("\n[4] Referral flow: code → signups → claim → premium gate");

  const referrer = await createDummyUser({ gender: Gender.FEMALE, prefs: [GenderPreference.MALE] });
  const cookie = await sessionCookie(referrer);

  const statusRes = await api(cookie, "GET", "/api/referrals");
  const code: string = statusRes.data?.code;
  check(
    "GET /api/referrals returns code + join link + milestones",
    statusRes.status === 200 &&
      typeof code === "string" &&
      code.length === 8 &&
      statusRes.data.link.includes(`/join?ref=${code}`) &&
      statusRes.data.milestones?.length === 2,
    statusRes.data
  );

  // Referred signup #1 goes through the real verify-otp API with the code
  const refPhone = "19960001001";
  await prisma.whatsappOtp.create({
    data: {
      phoneNumber: refPhone,
      code: "111222",
      expiresAt: new Date(Date.now() + 5 * 60 * 1000),
    },
  });
  const verifyRes = await fetch(`${BASE}/api/auth/verify-otp`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      phoneNumber: refPhone,
      code: "111222",
      dob: "1998-04-04",
      gender: "MALE",
      genderPreference: "FEMALE",
      referralCode: code,
    }),
  });
  const verifyData = await verifyRes.json();
  const referred1 = await prisma.user.findUnique({ where: { whatsappNumber: refPhone } });
  check(
    "Signup via verify-otp with referral code links referredById",
    verifyRes.status === 200 && verifyData.ok && referred1?.referredById === referrer.id,
    { status: verifyRes.status, referredById: referred1?.referredById }
  );

  // Not yet successful — onboarding incomplete
  let status2 = await api(cookie, "GET", "/api/referrals");
  check("Referral doesn't count before onboarding completes", status2.data?.successfulReferrals === 0, status2.data?.successfulReferrals);

  // Complete onboarding for #1 and add two more completed referrals
  await prisma.profile.create({
    data: { userId: referred1!.id, name: "Ref One", bio: "x", city: "Portland", latitude: 45.5, longitude: -122.6, photos: [], onboardingStep: 4 },
  });
  for (let i = 2; i <= 3; i++) {
    const extra = await createDummyUser({ gender: Gender.MALE, prefs: [GenderPreference.FEMALE] });
    await prisma.user.update({ where: { id: extra.id }, data: { referredById: referrer.id } });
  }

  status2 = await api(cookie, "GET", "/api/referrals");
  check(
    "3 completed referrals counted, milestone 3 reached",
    status2.data?.successfulReferrals === 3 &&
      status2.data?.milestones?.find((m: any) => m.count === 3)?.reached === true,
    status2.data
  );

  // Premium gate is FREE before claiming
  const userBefore = await prisma.user.findUniqueOrThrow({ where: { id: referrer.id } });
  const { isPremium } = await import("../lib/premium");
  check("Referrer is not premium before claim", !isPremium(userBefore));

  // Claim milestone 3 → 7 bonus days
  const claim = await api(cookie, "POST", "/api/referrals/claim", { milestone: 3 });
  const userAfter = await prisma.user.findUniqueOrThrow({ where: { id: referrer.id } });
  check(
    "Claim applies 7 bonus premium days",
    claim.status === 200 && claim.data?.bonusDays === 7 && userAfter.referralBonusDaysRemaining === 7,
    { claim: claim.data, days: userAfter.referralBonusDaysRemaining }
  );
  check("Premium gate unlocks via bonus days (isPremium true)", isPremium(userAfter));

  // Discover honors the gate (no daily-limit block for premium)
  const discover = await api(cookie, "GET", "/api/discover");
  check("GET /api/discover reports premium=true", discover.data?.premium === true, discover.data?.premium);

  // Idempotency: second claim rejected, days unchanged
  const claim2 = await api(cookie, "POST", "/api/referrals/claim", { milestone: 3 });
  const userFinal = await prisma.user.findUniqueOrThrow({ where: { id: referrer.id } });
  check(
    "Double-claim rejected (409), bonus days unchanged",
    claim2.status === 409 && userFinal.referralBonusDaysRemaining === 7,
    { status: claim2.status, days: userFinal.referralBonusDaysRemaining }
  );

  // Unreached milestone rejected
  const claim10 = await api(cookie, "POST", "/api/referrals/claim", { milestone: 10 });
  check("Unreached milestone (10) rejected with 422", claim10.status === 422, claim10.status);
}

// ── 5. Retention nudges ─────────────────────────────────────────────────
async function testRetentionNudges() {
  console.log("\n[5] Retention nudges (admin trigger, force mode)");

  const fourDaysAgo = new Date(Date.now() - 4 * 24 * 60 * 60 * 1000);
  const sixDaysAgo = new Date(Date.now() - 6 * 24 * 60 * 60 * 1000);

  // Rule 1: match older than 3 days with zero messages
  const quiet = await createDummyUser({ gender: Gender.FEMALE, prefs: [GenderPreference.MALE] });
  const quietPartner = await createDummyUser({ gender: Gender.MALE, prefs: [GenderPreference.FEMALE] });
  await prisma.match.create({
    data: { userAId: quiet.id, userBId: quietPartner.id, status: MatchStatus.ACTIVE, matchedAt: fourDaysAgo },
  });

  // Rule 2: hasn't opened the app in 5+ days (no match, no likes)
  const dormant = await createDummyUser({
    gender: Gender.FEMALE,
    prefs: [GenderPreference.MALE],
    lastActiveAt: sixDaysAgo,
  });

  // Rule 3: FREE user with 3 pending likes
  const liked = await createDummyUser({ gender: Gender.FEMALE, prefs: [GenderPreference.MALE] });
  for (let i = 0; i < 3; i++) {
    const liker = await createDummyUser({ gender: Gender.MALE, prefs: [GenderPreference.FEMALE] });
    await prisma.swipe.create({
      data: { swiperId: liker.id, swipedId: liked.id, direction: SwipeDirection.LIKE },
    });
  }

  // Opted out but would otherwise match rule 2
  const optedOut = await createDummyUser({
    gender: Gender.FEMALE,
    prefs: [GenderPreference.MALE],
    digestEnabled: false,
    lastActiveAt: sixDaysAgo,
  });

  const cookie = await adminCookie();
  const { status, data } = await api(cookie, "POST", "/api/admin/trigger-retention-nudges");

  check("POST /api/admin/trigger-retention-nudges returns 200", status === 200);
  const sentFor = (id: string) => data?.sent?.find((s: any) => s.userId === id)?.type;
  check("Gone-quiet user got nudge_quiet_match", sentFor(quiet.id) === "nudge_quiet_match", sentFor(quiet.id));
  check("Dormant user got nudge_return", sentFor(dormant.id) === "nudge_return", sentFor(dormant.id));
  check("FREE user with 3 likes got nudge_pending_likes", sentFor(liked.id) === "nudge_pending_likes", sentFor(liked.id));
  check(
    "Opted-out user skipped (weekly digest toggle honored)",
    !sentFor(optedOut.id) && data?.skipped?.some((s: any) => s.userId === optedOut.id && s.reason === "opted_out")
  );

  // Non-admin cannot trigger
  const userRes = await api(await sessionCookie(quiet), "POST", "/api/admin/trigger-retention-nudges");
  check("Non-admin gets 403", userRes.status === 403, userRes.status);
}

async function main() {
  console.log("=== Kindred Phase 7 Verification ===");

  await cleanupDummies();

  await testAnalytics();
  await testIcebreakerAb();
  await testDigest();
  await testReferrals();
  await testRetentionNudges();

  console.log(`\n=== Results: ${passed} passed, ${failed} failed ===`);
  await prisma.$disconnect();
  redis.disconnect();
  process.exit(failed > 0 ? 1 : 0);
}

main().catch(async (err) => {
  console.error("Fatal:", err);
  await prisma.$disconnect();
  redis.disconnect();
  process.exit(1);
});
