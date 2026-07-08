import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getRedis, redisConfigured } from "@/lib/redis";

export const dynamic = "force-dynamic";

type CheckResult = "ok" | "fallback" | "error";

async function checkDb(): Promise<CheckResult> {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return "ok";
  } catch {
    return "error";
  }
}

async function checkRedis(): Promise<CheckResult> {
  if (!redisConfigured()) return "fallback";
  try {
    const pong = await getRedis()!.ping();
    return pong === "PONG" ? "ok" : "error";
  } catch {
    return "error";
  }
}

async function checkSocketio(): Promise<CheckResult> {
  const socketUrl =
    process.env.SOCKET_SERVER_URL ??
    process.env.SOCKET_INTERNAL_URL ??
    "http://localhost:3001";
  try {
    const res = await fetch(`${socketUrl}/health`, {
      signal: AbortSignal.timeout(3000),
    });
    return res.ok ? "ok" : "error";
  } catch {
    return "error";
  }
}

export async function GET() {
  const [db, redis, socketio] = await Promise.all([
    checkDb(),
    checkRedis(),
    checkSocketio(),
  ]);

  const healthy = db === "ok" && redis !== "error" && socketio === "ok";

  return NextResponse.json(
    { db, redis, socketio },
    { status: healthy ? 200 : 503 }
  );
}
