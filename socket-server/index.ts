import "dotenv/config";
import { createServer } from "http";
import { Server } from "socket.io";
import { createAdapter } from "@socket.io/redis-adapter";
import { decode } from "next-auth/jwt";
import { PrismaClient, MessageType } from "@prisma/client";
import {
  setUserOnline,
  setUserOffline,
  joinMatchRoom,
  leaveMatchRoom,
  isUserInMatchChat,
  isUserOnline,
} from "../lib/presence";
import { canSendMessageNotification } from "../lib/notification-cooldown";
import { createRedisClient, getRedis, redisConfigured } from "../lib/redis";
import { whatsappService } from "../services/whatsapp";
import { sendPushToUser } from "../services/push";
import { canonicalMediaUrl, signMediaUrl } from "../services/cloudinary";
import { checkIcebreakerConversion } from "../lib/icebreaker-conversion";
import cron from "node-cron";
import { runWeeklyDigest } from "../lib/digest";
import { decrementReferralBonusDays, runRetentionNudges } from "../lib/retention";

const prisma = new PrismaClient();
// Render/Railway inject PORT; SOCKET_PORT is for local docker-style setups.
const PORT = parseInt(process.env.PORT ?? process.env.SOCKET_PORT ?? "3001", 10);
const CORS_ORIGIN = process.env.NEXTAUTH_URL ?? "http://localhost:3000";
const AUTH_SECRET = process.env.NEXTAUTH_SECRET ?? "";
// Shared secret for server-to-server emits from Next.js API routes
const EMIT_SECRET = process.env.INTERNAL_EMIT_SECRET || AUTH_SECRET;

if (!AUTH_SECRET) {
  console.error("[Socket] NEXTAUTH_SECRET is not set — refusing to start.");
  process.exit(1);
}

// Internal endpoints: /internal/emit (Next.js → socket rooms) and /health.
const httpServer = createServer((req, res) => {
  if (req.method === "GET" && req.url === "/health") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ ok: true, redis: redisConfigured() ? "ok" : "fallback" }));
    return;
  }

  if (req.method === "POST" && req.url === "/internal/emit") {
    if (req.headers["x-internal-secret"] !== EMIT_SECRET) {
      res.writeHead(403).end();
      return;
    }
    let body = "";
    req.on("data", (chunk) => (body += chunk));
    req.on("end", () => {
      try {
        const { room, event, payload } = JSON.parse(body);
        io.to(room).emit(event, payload);
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true }));
      } catch {
        res.writeHead(400).end();
      }
    });
    return;
  }
  res.writeHead(404).end();
});

const io = new Server(httpServer, {
  cors: { origin: CORS_ORIGIN, credentials: true },
});

// Redis adapter: multiple Socket.io instances share rooms/broadcasts.
if (redisConfigured()) {
  const pubClient = createRedisClient()!;
  const subClient = createRedisClient()!;
  io.adapter(createAdapter(pubClient, subClient));
  console.log("[Socket] Redis adapter enabled");
} else {
  console.log("[Socket] Running with in-memory adapter (single instance)");
}

io.use(async (socket, next) => {
  try {
    const token = socket.handshake.auth.token as string | undefined;
    if (!token) return next(new Error("Unauthorized"));

    const decoded = await decode({
      token,
      secret: AUTH_SECRET,
    });

    if (!decoded?.id) return next(new Error("Unauthorized"));

    socket.data.userId = decoded.id as string;
    next();
  } catch {
    next(new Error("Unauthorized"));
  }
});

async function verifyMatchAccess(matchId: string, userId: string) {
  const match = await prisma.match.findUnique({ where: { id: matchId } });
  if (!match || match.status !== "ACTIVE") return null;
  if (match.userAId !== userId && match.userBId !== userId) return null;
  return match;
}

io.on("connection", async (socket) => {
  const userId = socket.data.userId as string;
  await setUserOnline(userId, socket.id);
  console.log(`[Socket] User ${userId} connected (${socket.id})`);

  socket.on("join_match", async ({ matchId }: { matchId: string }) => {
    const match = await verifyMatchAccess(matchId, userId);
    if (!match) {
      socket.emit("error", { message: "Access denied" });
      return;
    }
    socket.join(`match:${matchId}`);
    await joinMatchRoom(userId, matchId, socket.id);
  });

  socket.on("leave_match", async ({ matchId }: { matchId: string }) => {
    socket.leave(`match:${matchId}`);
    await leaveMatchRoom(userId, matchId);
  });

  socket.on(
    "typing",
    ({ matchId, isTyping }: { matchId: string; isTyping: boolean }) => {
      socket.to(`match:${matchId}`).emit("typing", { matchId, userId, isTyping });
    }
  );

  socket.on(
    "mark_read",
    async ({
      matchId,
      messageIds,
    }: {
      matchId: string;
      messageIds: string[];
    }) => {
      const match = await verifyMatchAccess(matchId, userId);
      if (!match || messageIds.length === 0) return;

      const readAt = new Date();
      await prisma.message.updateMany({
        where: {
          id: { in: messageIds },
          matchId,
          senderId: { not: userId },
          readAt: null,
        },
        data: { readAt },
      });

      io.to(`match:${matchId}`).emit("message_read", {
        matchId,
        messageIds,
        readAt: readAt.toISOString(),
      });
    }
  );

  socket.on(
    "send_message",
    async ({
      matchId,
      content,
      type,
    }: {
      matchId: string;
      content: string;
      type: MessageType;
    }) => {
      const match = await verifyMatchAccess(matchId, userId);
      if (!match) {
        socket.emit("error", { message: "Access denied" });
        return;
      }

      // Voice/video content is a Cloudinary URL: persist the canonical form,
      // broadcast a freshly signed one for playback.
      const storedContent =
        type === "TEXT" ? content : canonicalMediaUrl(content);

      const message = await prisma.message.create({
        data: { matchId, senderId: userId, content: storedContent, type },
      });

      const payload = {
        id: message.id,
        matchId: message.matchId,
        senderId: message.senderId,
        content: type === "TEXT" ? message.content : signMediaUrl(message.content),
        type: message.type,
        sentAt: message.sentAt.toISOString(),
        readAt: null,
      };

      io.to(`match:${matchId}`).emit("message_new", payload);

      // A/B tracking: fire-and-forget conversion check
      void checkIcebreakerConversion(prisma, matchId);

      const recipientId =
        match.userAId === userId ? match.userBId : match.userAId;

      const recipientInChat = await isUserInMatchChat(recipientId, matchId);

      if (!recipientInChat && (await canSendMessageNotification(matchId, recipientId))) {
        const [recipient, sender] = await Promise.all([
          prisma.user.findUnique({
            where: { id: recipientId },
            include: { profile: true },
          }),
          prisma.user.findUnique({
            where: { id: userId },
            include: { profile: true },
          }),
        ]);

        if (recipient) {
          const senderName = sender?.profile?.name ?? "Your match";
          const preview =
            type === "TEXT"
              ? content.slice(0, 80)
              : type === "VOICE"
                ? "🎤 Voice message"
                : "🎬 Video clip";

          await whatsappService.sendNotification({
            type: "new_message",
            recipientPhone: recipient.whatsappNumber,
            params: { senderName, preview, matchId },
          });

          // Mark for the weekly digest: this user got a message notification
          // in the last 24h, so the digest will skip them (they're active)
          await getRedis()?.set(
            `wa_msg_notif:${recipientId}`,
            Date.now().toString(),
            "EX",
            24 * 60 * 60
          );

          // Web push only when the recipient has no socket connected at all
          if (!(await isUserOnline(recipientId))) {
            await sendPushToUser(recipientId, {
              title: `New message from ${senderName}`,
              body: preview,
              url: `/chat/${matchId}`,
            });
          }
        }
      }
    }
  );

  socket.on("disconnect", async () => {
    await setUserOffline(userId, socket.id);
    console.log(`[Socket] User ${userId} disconnected`);
  });
});

// ── Scheduled jobs ──────────────────────────────────────────────────────
// Weekly digest: hourly tick; runWeeklyDigest sends only to users whose
// approximate local time (from profile longitude) is Sunday 10:00 AM.
cron.schedule("0 * * * *", () => {
  runWeeklyDigest().catch((err) => console.error("[digest] cron failed:", err));
});

// Retention nudges + referral bonus day tick: daily at 9:00 UTC.
cron.schedule(
  "0 9 * * *",
  () => {
    runRetentionNudges().catch((err) => console.error("[nudges] cron failed:", err));
    decrementReferralBonusDays().catch((err) =>
      console.error("[nudges] bonus decrement failed:", err)
    );
  },
  { timezone: "UTC" }
);

// Transient DB/Redis failures inside async socket handlers must not kill
// the whole server (Node 22 exits on unhandled rejections by default)
process.on("unhandledRejection", (reason) => {
  console.error("[Socket] Unhandled rejection (continuing):", reason);
});

httpServer.listen(PORT, () => {
  console.log(`[Socket] Server running on port ${PORT}`);
  console.log("[Socket] Cron jobs scheduled: weekly digest (hourly), retention nudges (9:00 UTC)");
});
