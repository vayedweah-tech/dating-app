// Relative import so this module also loads in the standalone
// socket-server process (tsx does not resolve "@/" aliases).
import webpush from "web-push";
import { prisma } from "../lib/prisma";

/**
 * Web Push notification service.
 * Stubs to console logging when VAPID keys are missing
 * (same pattern as the WhatsApp service).
 */

export type PushPayload = {
  title: string;
  body: string;
  /** Deep link opened when the notification is clicked. */
  url: string;
};

let vapidApplied = false;

function pushConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY
  );
}

function ensureVapid() {
  if (vapidApplied) return;
  webpush.setVapidDetails(
    "mailto:support@kindred.dev",
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!,
    process.env.VAPID_PRIVATE_KEY!
  );
  vapidApplied = true;
}

export async function sendPushToUser(
  userId: string,
  payload: PushPayload
): Promise<void> {
  if (!pushConfigured()) {
    console.log(`[Push STUB] To user ${userId}:`, JSON.stringify(payload));
    return;
  }

  const subscriptions = await prisma.pushSubscription.findMany({
    where: { userId },
  });
  if (subscriptions.length === 0) return;

  ensureVapid();

  const body = JSON.stringify({
    title: payload.title,
    body: payload.body,
    icon: "/icon-192.png",
    data: { url: payload.url },
  });

  await Promise.all(
    subscriptions.map(async (sub) => {
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: { p256dh: sub.p256dh, auth: sub.auth },
          },
          body
        );
      } catch (error: unknown) {
        const statusCode = (error as { statusCode?: number }).statusCode;
        // 404/410 = subscription expired or revoked by the browser
        if (statusCode === 404 || statusCode === 410) {
          await prisma.pushSubscription
            .delete({ where: { id: sub.id } })
            .catch(() => {});
        } else {
          console.warn(`[Push] Failed to send to ${sub.endpoint}:`, error);
        }
      }
    })
  );
}

export const pushService = { sendPushToUser, pushConfigured };
