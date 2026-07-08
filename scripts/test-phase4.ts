/**
 * Phase 4 end-to-end verification script.
 *
 * Exercises against a running dev server (http://localhost:3000):
 *  1. Mutual match → WhatsApp handoff consent flow → phone exposed only after both consent
 *  2. Unmatch → handoff deactivated, phone hidden, match hidden from list
 *  3. Report → admin queue → suspend → login blocked; ban → login blocked
 *  4. Match list with last message + unread count
 *  5. Profile photo edit → back to PENDING → admin re-approve → VERIFIED
 *
 * Run: npx tsx scripts/test-phase4.ts
 */
import "dotenv/config";
import { encode } from "next-auth/jwt";
import { PrismaClient, UserRole, VerifiedStatus } from "@prisma/client";

const prisma = new PrismaClient();
const BASE = "http://localhost:3000";
const SECRET = process.env.NEXTAUTH_SECRET!;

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

async function sessionCookie(user: {
  id: string;
  whatsappNumber: string;
  role: string;
  verifiedStatus: string;
}) {
  const token = await encode({
    token: {
      id: user.id,
      whatsappNumber: user.whatsappNumber,
      role: user.role,
      verifiedStatus: user.verifiedStatus,
    },
    secret: SECRET,
  });
  return `next-auth.session-token=${token}`;
}

async function api(
  cookie: string,
  method: string,
  path: string,
  body?: unknown
) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      cookie,
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  let data: any = null;
  try {
    data = await res.json();
  } catch {
    /* non-JSON response */
  }
  return { status: res.status, data };
}

/** Attempts email/password login through NextAuth; returns the error string (null on success). */
async function tryLogin(email: string, password: string): Promise<string | null> {
  const csrfRes = await fetch(`${BASE}/api/auth/csrf`);
  const { csrfToken } = await csrfRes.json();
  const cookies = csrfRes.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");

  const res = await fetch(`${BASE}/api/auth/callback/email-password?json=true`, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      cookie: cookies,
    },
    body: new URLSearchParams({ csrfToken, email, password, json: "true" }),
    redirect: "manual",
  });

  const location = res.headers.get("location") ?? "";
  const data = await res.json().catch(() => ({}) as any);
  const url: string = data?.url ?? location;
  if (url.includes("error=")) {
    return decodeURIComponent(url.split("error=")[1].split("&")[0]);
  }
  return null;
}

async function main() {
  console.log("=== Phase 4 end-to-end verification ===\n");

  // -- Setup: fetch seed users, reset any prior state between them
  const [jordan, sam, admin] = await Promise.all([
    prisma.user.findUniqueOrThrow({ where: { email: "jordan@kindred.dev" } }),
    prisma.user.findUniqueOrThrow({ where: { email: "sam@kindred.dev" } }),
    prisma.user.findUniqueOrThrow({ where: { email: "admin@kindred.dev" } }),
  ]);

  await prisma.user.updateMany({
    where: { id: { in: [jordan.id, sam.id] } },
    data: {
      role: UserRole.USER,
      suspendedUntil: null,
      verifiedStatus: VerifiedStatus.VERIFIED,
    },
  });
  await prisma.swipe.deleteMany({
    where: {
      OR: [
        { swiperId: jordan.id, swipedId: sam.id },
        { swiperId: sam.id, swipedId: jordan.id },
      ],
    },
  });
  await prisma.match.deleteMany({
    where: {
      OR: [
        { userAId: jordan.id, userBId: sam.id },
        { userAId: sam.id, userBId: jordan.id },
      ],
    },
  });
  await prisma.report.deleteMany({
    where: { reporterId: { in: [jordan.id, sam.id] } },
  });

  const jordanCookie = await sessionCookie({ ...jordan, verifiedStatus: "VERIFIED" });
  const samCookie = await sessionCookie({ ...sam, verifiedStatus: "VERIFIED" });
  const adminCookie = await sessionCookie(admin);

  // -- 1. Mutual match
  console.log("1. Mutual match via swipes");
  const s1 = await api(jordanCookie, "POST", "/api/swipes", {
    swipedId: sam.id,
    direction: "LIKE",
  });
  check("jordan LIKE sam accepted", s1.status === 200, s1);
  const s2 = await api(samCookie, "POST", "/api/swipes", {
    swipedId: jordan.id,
    direction: "LIKE",
  });
  check("sam LIKE jordan → matched", s2.status === 200 && s2.data?.matched === true, s2);
  const matchId: string = s2.data.matchId;

  // -- 2. WhatsApp handoff
  console.log("\n2. WhatsApp handoff consent flow");
  const g0 = await api(jordanCookie, "GET", `/api/matches/${matchId}/whatsapp-consent`);
  check("initial: not activated, no phone", g0.data?.activated === false && g0.data?.whatsappNumber === null, g0);

  const c1 = await api(jordanCookie, "POST", `/api/matches/${matchId}/whatsapp-consent`);
  check(
    "jordan consents: pending, no phone yet",
    c1.data?.myConsent === true && c1.data?.activated === false && c1.data?.whatsappNumber === null,
    c1
  );

  const gSam = await api(samCookie, "GET", `/api/matches/${matchId}/whatsapp-consent`);
  check("sam sees theirConsent=true, still no phone", gSam.data?.theirConsent === true && gSam.data?.whatsappNumber === null, gSam);

  const c2 = await api(samCookie, "POST", `/api/matches/${matchId}/whatsapp-consent`);
  check(
    "sam consents: activated, jordan's phone exposed",
    c2.data?.activated === true && c2.data?.whatsappNumber === jordan.whatsappNumber,
    c2
  );

  const g1 = await api(jordanCookie, "GET", `/api/matches/${matchId}/whatsapp-consent`);
  check("jordan now sees sam's phone", g1.data?.whatsappNumber === sam.whatsappNumber, g1);

  // -- 3. Match list + unread
  console.log("\n3. Match list with last message + unread count");
  await prisma.message.create({
    data: { matchId, senderId: jordan.id, content: "Hey Sam!", type: "TEXT" },
  });
  const list = await api(samCookie, "GET", "/api/matches");
  const entry = list.data?.matches?.find((m: any) => m.matchId === matchId);
  check("match appears in sam's list", Boolean(entry), list.data);
  check("last message preview correct", entry?.lastMessage?.content === "Hey Sam!", entry);
  check("unread count = 1", entry?.unreadCount === 1, entry);
  check("unreadTotal ≥ 1", list.data?.unreadTotal >= 1, list.data?.unreadTotal);

  // -- 4. Unmatch
  console.log("\n4. Unmatch deactivates handoff + hides chat");
  const un = await api(jordanCookie, "POST", `/api/matches/${matchId}/unmatch`);
  check("unmatch succeeds", un.status === 200, un);

  const g2 = await api(samCookie, "GET", `/api/matches/${matchId}/whatsapp-consent`);
  check("after unmatch: not activated, phone hidden", g2.data?.activated === false && g2.data?.whatsappNumber === null, g2);

  const list2 = await api(samCookie, "GET", "/api/matches");
  check(
    "match hidden from list",
    !list2.data?.matches?.some((m: any) => m.matchId === matchId),
    list2.data
  );

  const handoff = await prisma.whatsappHandoff.findUnique({ where: { matchId } });
  check("handoff activatedAt nulled in DB", handoff?.activatedAt === null, handoff);

  // -- 5. Report → admin suspend → login blocked
  console.log("\n5. Report + admin moderation (suspend)");
  const rep = await api(samCookie, "POST", "/api/reports", {
    reportedId: jordan.id,
    reason: "Harassment",
    detail: "Test report detail",
  });
  check("report created", rep.status === 200, rep);

  const q1 = await api(adminCookie, "GET", "/api/admin/reports");
  const pending = q1.data?.reports?.find((r: any) => r.id === rep.data?.reportId);
  check("report visible in admin queue", Boolean(pending), q1.data);
  check("report shows reason + detail", pending?.reason === "Harassment" && pending?.detail === "Test report detail", pending);

  const act1 = await api(adminCookie, "POST", `/api/admin/reports/${rep.data.reportId}/action`, { action: "suspend" });
  check("suspend action succeeds", act1.status === 200, act1);

  const jordanAfter = await prisma.user.findUniqueOrThrow({ where: { id: jordan.id } });
  const sevenDays = 7 * 24 * 60 * 60 * 1000;
  check(
    "suspendedUntil ≈ 7 days out",
    Boolean(jordanAfter.suspendedUntil) &&
      Math.abs(jordanAfter.suspendedUntil!.getTime() - (Date.now() + sevenDays)) < 60_000,
    jordanAfter.suspendedUntil
  );

  const loginErr1 = await tryLogin("jordan@kindred.dev", "password123");
  check("suspended login blocked with message", Boolean(loginErr1?.toLowerCase().includes("suspended")), loginErr1);

  // -- 6. Ban → login blocked
  console.log("\n6. Ban flow");
  const rep2 = await api(samCookie, "POST", "/api/reports", {
    reportedId: jordan.id,
    reason: "Spam",
  });
  const act2 = await api(adminCookie, "POST", `/api/admin/reports/${rep2.data.reportId}/action`, { action: "ban" });
  check("ban action succeeds", act2.status === 200, act2);

  const jordanBanned = await prisma.user.findUniqueOrThrow({ where: { id: jordan.id } });
  check("role = BANNED", jordanBanned.role === UserRole.BANNED, jordanBanned.role);

  const loginErr2 = await tryLogin("jordan@kindred.dev", "password123");
  check("banned login blocked with message", Boolean(loginErr2?.toLowerCase().includes("banned")), loginErr2);

  // -- 7. Block via /api/blocks
  console.log("\n7. Block flow");
  const blk = await api(samCookie, "POST", "/api/blocks", { blockedId: jordan.id });
  check("block succeeds", blk.status === 200, blk);
  const blockSwipe = await prisma.swipe.findUnique({
    where: { swiperId_swipedId: { swiperId: sam.id, swipedId: jordan.id } },
  });
  check("PASS swipe recorded", blockSwipe?.direction === "PASS", blockSwipe);

  // -- 8. Profile edit → re-verification
  console.log("\n8. Profile photo edit re-triggers verification");
  const newPhotos = [
    "https://picsum.photos/seed/newsam1/600/800",
    "https://picsum.photos/seed/newsam2/600/800",
  ];
  const upd = await api(samCookie, "PUT", "/api/profile", {
    bio: "Updated bio",
    photos: newPhotos,
    searchRadiusKm: 100,
    genderPreferences: ["EVERYONE"],
  });
  check("profile update succeeds + flags re-verification", upd.status === 200 && upd.data?.reVerificationRequired === true, upd);

  const samAfter = await prisma.user.findUniqueOrThrow({
    where: { id: sam.id },
    include: { profile: true },
  });
  check("sam back to PENDING", samAfter.verifiedStatus === VerifiedStatus.PENDING, samAfter.verifiedStatus);
  check("photos + radius + bio saved", samAfter.profile?.searchRadiusKm === 100 && samAfter.profile?.bio === "Updated bio", samAfter.profile);

  const approve = await api(adminCookie, "POST", `/api/admin/verifications/${sam.id}/approve`);
  check("admin re-approves", approve.status === 200, approve);
  const samFinal = await prisma.user.findUniqueOrThrow({ where: { id: sam.id } });
  check("sam VERIFIED again", samFinal.verifiedStatus === VerifiedStatus.VERIFIED, samFinal.verifiedStatus);

  // -- Cleanup: restore jordan
  await prisma.user.update({
    where: { id: jordan.id },
    data: { role: UserRole.USER, suspendedUntil: null },
  });
  await prisma.report.deleteMany({ where: { reporterId: { in: [jordan.id, sam.id] } } });

  console.log(`\n=== Results: ${passed} passed, ${failed} failed ===`);
  process.exit(failed > 0 ? 1 : 0);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
