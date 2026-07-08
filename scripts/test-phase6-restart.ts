/**
 * Post-restart check: swipe counter must survive an app restart because it
 * lives in Redis. Regenerates a session for the phase6 swiper and reads
 * /api/discover to confirm the counter still reflects 3 swipes.
 *
 * Run after restarting the dev server, following scripts/test-phase6.ts.
 */
import "dotenv/config";
import Redis from "ioredis";
import { encode } from "next-auth/jwt";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const redis = new Redis(process.env.REDIS_URL ?? "redis://localhost:6379");

async function main() {
  const swiper = await prisma.user.findFirst({
    where: { email: { startsWith: "phase6-dummy" } },
    orderBy: { createdAt: "asc" },
  });
  if (!swiper) throw new Error("Run scripts/test-phase6.ts first");

  const date = new Date().toISOString().slice(0, 10);
  const redisCount = await redis.get(`swipe_count:${swiper.id}:${date}`);
  console.log(`Redis count after restart: ${redisCount} (expected 3)`);

  const token = await encode({
    token: {
      id: swiper.id,
      whatsappNumber: swiper.whatsappNumber,
      role: "USER",
      verifiedStatus: "VERIFIED",
    },
    secret: process.env.NEXTAUTH_SECRET!,
  });

  const res = await fetch("http://localhost:3000/api/discover", {
    headers: { cookie: `next-auth.session-token=${token}` },
  });
  const data = await res.json();
  console.log(
    `GET /api/discover → ${res.status}; premium=${data.premium} remaining=${data.remaining} (expected 47)`
  );

  const ok = redisCount === "3" && data.remaining === 47;
  console.log(ok ? "✅ Swipe count survived the restart" : "❌ Mismatch");

  await prisma.$disconnect();
  redis.disconnect();
  process.exit(ok ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
