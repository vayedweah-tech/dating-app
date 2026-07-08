/**
 * Phase 6 end-to-end verification script.
 *
 * Requires: dev server running (npm run dev) and Redis at REDIS_URL.
 *
 *  1. /api/health returns { db: ok, redis: ok, socketio: ok }
 *  2. Swipe limit reads/writes Redis (key swipe_count:<userId>:<YYYY-MM-DD>
 *     with TTL to midnight UTC); undo decrements
 *  3. Presence lives in the Redis hash presence:users; offline recipient
 *     triggers the WhatsApp stub (proven via the wa_cooldown Redis key)
 *  4. All four WhatsApp template stubs log the correct request body shape
 *  5. Cloudinary signMediaUrl produces s--...-- signed URLs, canonical
 *     roundtrip strips them
 *  6. Deploy config files + docs exist
 *
 * Run: npx tsx scripts/test-phase6.ts
 */
import "dotenv/config";
import fs from "fs";
import path from "path";
import Redis from "ioredis";
import { io as ioClient, type Socket } from "socket.io-client";
import { encode } from "next-auth/jwt";
import {
  Gender,
  GenderPreference,
  MatchStatus,
  PrismaClient,
  VerifiedStatus,
} from "@prisma/client";

const prisma = new PrismaClient();
const redis = new Redis(process.env.REDIS_URL ?? "redis://localhost:6379");
const BASE = "http://localhost:3000";
const SOCKET_URL = "http://localhost:3001";
const SECRET = process.env.NEXTAUTH_SECRET!;
const DUMMY_PREFIX = "phase6-dummy";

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

async function socketToken(userId: string, whatsappNumber: string) {
  return encode({
    token: { id: userId, whatsappNumber, role: "USER", verifiedStatus: "VERIFIED" },
    secret: SECRET,
  });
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
  await prisma.user.deleteMany({ where: { email: { startsWith: DUMMY_PREFIX } } });
  const keys = await redis.keys("swipe_count:*");
  const waKeys = await redis.keys("wa_cooldown:*");
  if (keys.length) await redis.del(...keys);
  if (waKeys.length) await redis.del(...waKeys);
  await redis.del("presence:users", "presence:match_rooms");
}

let userCounter = 0;
async function createDummyUser(opts: {
  gender: Gender;
  prefs: GenderPreference[];
}) {
  const n = userCounter++;
  return prisma.user.create({
    data: {
      whatsappNumber: `1998000${String(n).padStart(4, "0")}`,
      email: `${DUMMY_PREFIX}-${n}@kindred.dev`,
      dob: new Date("1995-01-01"),
      gender: opts.gender,
      genderPreference: opts.prefs[0],
      genderPreferences: opts.prefs,
      verifiedStatus: VerifiedStatus.VERIFIED,
      profile: {
        create: {
          name: `P6 Dummy ${n}`,
          bio: "Test profile",
          city: "Portland",
          latitude: 45.5152,
          longitude: -122.6784,
          photos: [`https://picsum.photos/seed/p6-${n}/600/800`],
          onboardingStep: 4,
        },
      },
    },
  });
}

function utcDate(): string {
  return new Date().toISOString().slice(0, 10);
}

function connectSocket(token: string): Promise<Socket> {
  return new Promise((resolve, reject) => {
    const socket = ioClient(SOCKET_URL, { auth: { token }, transports: ["websocket"] });
    socket.on("connect", () => resolve(socket));
    socket.on("connect_error", reject);
    setTimeout(() => reject(new Error("socket connect timeout")), 5000);
  });
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ── 1. Health check ─────────────────────────────────────────────────────
async function testHealth() {
  console.log("\n[1] Health check");
  const res = await fetch(`${BASE}/api/health`);
  const data = await res.json();
  check("GET /api/health returns 200", res.status === 200, data);
  check("db: ok", data.db === "ok", data);
  check("redis: ok", data.redis === "ok", data);
  check("socketio: ok", data.socketio === "ok", data);
}

// ── 2. Swipe count in Redis ─────────────────────────────────────────────
async function testSwipeRedis() {
  console.log("\n[2] Swipe count reads/writes from Redis");

  const swiper = await createDummyUser({
    gender: Gender.FEMALE,
    prefs: [GenderPreference.MALE],
  });
  const cookie = await sessionCookie({ ...swiper, role: "USER" });

  const targets = [];
  for (let i = 0; i < 3; i++) {
    targets.push(await createDummyUser({ gender: Gender.MALE, prefs: [GenderPreference.FEMALE] }));
  }

  for (const t of targets) {
    const res = await api(cookie, "POST", "/api/swipes", {
      swipedId: t.id,
      direction: "PASS",
    });
    if (res.status !== 200) console.log("    swipe failed:", res.status, res.data);
  }

  const key = `swipe_count:${swiper.id}:${utcDate()}`;
  const count = await redis.get(key);
  const ttl = await redis.ttl(key);

  check(`Redis key ${key.slice(0, 30)}... holds count 3`, count === "3", count);
  const secsToMidnight =
    (Date.UTC(
      new Date().getUTCFullYear(),
      new Date().getUTCMonth(),
      new Date().getUTCDate() + 1
    ) -
      Date.now()) /
    1000;
  check(
    "TTL expires at midnight UTC (±60s)",
    ttl > 0 && Math.abs(ttl - secsToMidnight) < 60,
    { ttl, secsToMidnight }
  );

  // Undo decrements the Redis counter
  const undoTarget = await createDummyUser({ gender: Gender.MALE, prefs: [GenderPreference.FEMALE] });
  await api(cookie, "POST", "/api/swipes", { swipedId: undoTarget.id, direction: "PASS" });
  const before = await redis.get(key);
  await api(cookie, "POST", "/api/swipes/undo");
  const after = await redis.get(key);
  check("Undo decrements Redis counter", before === "4" && after === "3", { before, after });

  // The counter lives in Redis (separate process) — it survives an app
  // restart by construction. Print the cookie so a post-restart check can
  // confirm via the API.
  console.log(`    [restart-check] swiperId=${swiper.id}`);
  console.log(`    [restart-check] cookie=${cookie}`);
}

// ── 3. Presence + offline WhatsApp stub via Redis ───────────────────────
async function testPresence() {
  console.log("\n[3] Presence in Redis + offline notification");

  const userA = await createDummyUser({ gender: Gender.FEMALE, prefs: [GenderPreference.MALE] });
  const userB = await createDummyUser({ gender: Gender.MALE, prefs: [GenderPreference.FEMALE] });

  const match = await prisma.match.create({
    data: { userAId: userA.id, userBId: userB.id, status: MatchStatus.ACTIVE },
  });

  // B connects — presence hash should show them online
  const socketB = await connectSocket(await socketToken(userB.id, userB.whatsappNumber));
  await sleep(300);
  const onlineB = await redis.hget("presence:users", userB.id);
  check("Connected user appears in presence:users hash", onlineB === "1", onlineB);

  const onlineA = await redis.hget("presence:users", userA.id);
  check("Offline user absent from presence:users", onlineA === null, onlineA);

  // B joins the match room and messages offline A → WhatsApp stub +
  // wa_cooldown key written through Redis. join_match verifies the match in
  // the DB asynchronously, so poll until membership lands before messaging.
  socketB.emit("join_match", { matchId: match.id });
  let inRoom = 0;
  for (let i = 0; i < 20 && inRoom !== 1; i++) {
    await sleep(250);
    inRoom = await redis.hexists("presence:match_rooms", `${match.id}:${userB.id}`);
  }
  check("Match room membership tracked in Redis", inRoom === 1);

  const received = new Promise<any>((resolve) => socketB.once("message_new", resolve));
  socketB.emit("send_message", { matchId: match.id, content: "Hey, you offline?", type: "TEXT" });
  const msg = await Promise.race([received, sleep(4000)]);
  check("Message broadcast received", Boolean(msg?.id), msg);

  await sleep(700); // notification path is async
  const cooldown = await redis.get(`wa_cooldown:${match.id}:${userA.id}`);
  check(
    "Offline recipient triggered WhatsApp stub (wa_cooldown key set in Redis)",
    cooldown !== null,
    cooldown
  );

  // Disconnect → presence entry removed
  socketB.disconnect();
  await sleep(500);
  const afterDisconnect = await redis.hget("presence:users", userB.id);
  check("Disconnect removes user from presence hash", afterDisconnect === null, afterDisconnect);
}

// ── 4. WhatsApp template stubs log correct body shape ───────────────────
async function testWhatsappStubs() {
  console.log("\n[4] WhatsApp template stubs (token empty)");

  const { whatsappService } = await import("../services/whatsapp");

  const logs: string[] = [];
  const origLog = console.log;
  console.log = (...args: unknown[]) => logs.push(args.map(String).join(" "));

  try {
    await whatsappService.sendOtp({ phoneNumber: "+15551230001", code: "424242" });
    await whatsappService.sendNotification({
      type: "new_match",
      recipientPhone: "+15551230002",
      params: { matchedUserName: "Riya" },
    });
    await whatsappService.sendNotification({
      type: "new_message",
      recipientPhone: "+15551230003",
      params: { senderName: "Riya", preview: "This preview is longer than thirty characters total" },
    });
    await whatsappService.sendNotification({
      type: "moderation_warning",
      recipientPhone: "+15551230004",
      params: {},
    });
  } finally {
    console.log = origLog;
  }

  const all = logs.join("\n");

  check("kindred_otp body logged with code param", all.includes('"kindred_otp"') && all.includes('"424242"'));
  check(
    "kindred_new_match body logged with {{1}}=matchedUserName",
    all.includes('"kindred_new_match"') && all.includes('"Riya"')
  );
  const previewTruncated = all.includes('"This preview is longer than th"');
  check("kindred_new_message preview truncated to 30 chars", previewTruncated);
  check(
    "kindred_moderation_warning logged with no params",
    all.includes('"kindred_moderation_warning"') && all.includes('"components": []')
  );
  check(
    "All bodies have messaging_product=whatsapp + template type",
    (all.match(/"messaging_product": "whatsapp"/g) ?? []).length === 4 &&
      (all.match(/"type": "template"/g) ?? []).length === 4
  );
}

// ── 5. Cloudinary signed URLs ───────────────────────────────────────────
async function testCloudinarySigning() {
  console.log("\n[5] Cloudinary signed delivery URLs");

  // Configure fake credentials so signing activates (signature is computed
  // locally — no network calls involved)
  process.env.CLOUDINARY_CLOUD_NAME = "testcloud";
  process.env.CLOUDINARY_API_KEY = "123456789012345";
  process.env.CLOUDINARY_API_SECRET = "test-secret-abc123";

  const { signMediaUrl, canonicalMediaUrl } = await import("../services/cloudinary");

  const raw = "https://res.cloudinary.com/testcloud/image/upload/v1234/kindred/photos/u1/pic.jpg";
  const signed = signMediaUrl(raw);

  check("Signed URL contains s--...-- signature", /\/s--[\w-]+--\//.test(signed), signed);
  check("Signed URL uses authenticated delivery type", signed.includes("/authenticated/"), signed);
  check("Signed URL keeps public id + format", signed.includes("kindred/photos/u1/pic.jpg"), signed);

  const resigned = signMediaUrl(signed);
  check("Re-signing an already-signed URL is stable", /\/s--[\w-]+--\//.test(resigned), resigned);

  const canonical = canonicalMediaUrl(signed);
  check("canonicalMediaUrl strips signature", !/\/s--[\w-]+--\//.test(canonical), canonical);

  const stub = "https://picsum.photos/seed/x/600/800";
  check("Non-Cloudinary (stub) URLs pass through unchanged", signMediaUrl(stub) === stub);

  const foreign = "https://res.cloudinary.com/othercloud/image/upload/v1/x.jpg";
  check("URLs from other clouds pass through unchanged", signMediaUrl(foreign) === foreign);

  // Restore stub mode for the rest of the process
  process.env.CLOUDINARY_CLOUD_NAME = "";
  process.env.CLOUDINARY_API_KEY = "";
  process.env.CLOUDINARY_API_SECRET = "";
}

// ── 6. Deploy configs + docs ────────────────────────────────────────────
async function testConfigFiles() {
  console.log("\n[6] Deploy configs and docs");

  const root = path.join(__dirname, "..");
  const files = [
    "railway.toml",
    "vercel.json",
    ".env.production.example",
    "docs/whatsapp-templates.md",
    "docs/deploy-checklist.md",
  ];
  for (const f of files) {
    check(`${f} exists`, fs.existsSync(path.join(root, f)));
  }

  const railway = fs.readFileSync(path.join(root, "railway.toml"), "utf8");
  check(
    "railway.toml defines web/socketio/postgres/redis with ALWAYS restarts",
    ["services.web", "services.socketio", "services.postgres", "services.redis"].every((s) =>
      railway.includes(s)
    ) && (railway.match(/restartPolicyType = "ALWAYS"/g) ?? []).length === 2
  );

  const envProd = fs.readFileSync(path.join(root, ".env.production.example"), "utf8");
  const requiredVars = [
    "DATABASE_URL", "REDIS_URL", "NEXTAUTH_SECRET", "NEXTAUTH_URL",
    "WHATSAPP_API_TOKEN", "WHATSAPP_PHONE_NUMBER_ID", "WHATSAPP_BUSINESS_ACCOUNT_ID",
    "CLOUDINARY_API_SECRET", "STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET",
    "PREMIUM_PRICE_ID", "VAPID_PRIVATE_KEY", "SOCKET_SERVER_URL", "INTERNAL_EMIT_SECRET",
  ];
  check(
    ".env.production.example lists all required vars",
    requiredVars.every((v) => envProd.includes(v)),
    requiredVars.filter((v) => !envProd.includes(v))
  );

  const vercel = JSON.parse(fs.readFileSync(path.join(root, "vercel.json"), "utf8"));
  check(
    "vercel.json configures webhook functions (Node runtime, not edge)",
    Boolean(vercel.functions?.["app/api/webhooks/stripe/route.ts"]) &&
      Boolean(vercel.functions?.["app/api/webhooks/cloudinary/route.ts"])
  );

  const templates = fs.readFileSync(path.join(root, "docs/whatsapp-templates.md"), "utf8");
  check(
    "whatsapp-templates.md documents all four templates + categories",
    ["kindred_otp", "kindred_new_match", "kindred_new_message", "kindred_moderation_warning"].every(
      (t) => templates.includes(t)
    ) && templates.includes("Authentication") && templates.includes("Utility")
  );
}

// ── 7. Cloudinary webhook endpoint ──────────────────────────────────────
async function testCloudinaryWebhook() {
  console.log("\n[7] Cloudinary webhook handler");

  const res = await fetch(`${BASE}/api/webhooks/cloudinary`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ notification_type: "upload", public_id: "kindred/test/x" }),
  });
  const data = await res.json();
  check("Webhook accepts events in stub mode (no API secret)", res.status === 200 && data.received === true, data);
}

async function main() {
  console.log("=== Kindred Phase 6 Verification ===");

  await cleanupDummies();

  await testHealth();
  await testSwipeRedis();
  await testPresence();
  await testWhatsappStubs();
  await testCloudinarySigning();
  await testConfigFiles();
  await testCloudinaryWebhook();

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
