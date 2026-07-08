import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";

/**
 * POST /api/webhooks/cloudinary — receives upload/moderation notifications.
 *
 * Verifies the X-Cld-Signature header (SHA-1 of raw body + timestamp +
 * API secret) when CLOUDINARY_API_SECRET is set; accepts unverified events
 * in dev stub mode. Currently logs events — the moderation branch is the
 * hook point for Cloudinary's AI content moderation add-on (auto-flagging
 * explicit photos/videos for the admin queue).
 */

export const dynamic = "force-dynamic";

function verifySignature(
  rawBody: string,
  signature: string | null,
  timestamp: string | null
): boolean {
  const secret = process.env.CLOUDINARY_API_SECRET;
  if (!secret) return true; // dev stub mode — nothing to verify against

  if (!signature || !timestamp) return false;

  // Reject stale notifications (>2h) to prevent replay
  const age = Math.abs(Date.now() / 1000 - parseInt(timestamp, 10));
  if (Number.isNaN(age) || age > 7200) return false;

  const expected = crypto
    .createHash("sha1")
    .update(rawBody + timestamp + secret)
    .digest("hex");

  const provided = Buffer.from(signature);
  const expectedBuf = Buffer.from(expected);
  return (
    provided.length === expectedBuf.length &&
    crypto.timingSafeEqual(provided, expectedBuf)
  );
}

export async function POST(request: NextRequest) {
  const rawBody = await request.text();
  const signature = request.headers.get("x-cld-signature");
  const timestamp = request.headers.get("x-cld-timestamp");

  if (!verifySignature(rawBody, signature, timestamp)) {
    return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
  }

  let event: Record<string, unknown>;
  try {
    event = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const notificationType = event.notification_type as string | undefined;

  switch (notificationType) {
    case "moderation":
      // Hook point for the AI moderation add-on: event.moderation_status is
      // "approved" or "rejected" for event.public_id.
      console.log(
        `[Cloudinary webhook] Moderation ${event.moderation_status} for ${event.public_id}`
      );
      break;
    case "upload":
      console.log(`[Cloudinary webhook] Upload completed: ${event.public_id}`);
      break;
    default:
      console.log(`[Cloudinary webhook] ${notificationType ?? "unknown"} event received`);
  }

  return NextResponse.json({ received: true });
}
