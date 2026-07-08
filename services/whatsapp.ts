/**
 * WhatsApp Cloud API service.
 *
 * Sends template messages via graph.facebook.com when WHATSAPP_API_TOKEN and
 * WHATSAPP_PHONE_NUMBER_ID are set; otherwise logs the full request body to
 * the console (dev stub — no change to the local workflow).
 *
 * Templates (must be approved in Meta Business Manager, see
 * /docs/whatsapp-templates.md):
 *   kindred_otp                  — AUTHENTICATION, {{1}} = code
 *   kindred_new_match            — UTILITY, {{1}} = matched user's name
 *   kindred_new_message          — UTILITY, {{1}} = sender name, {{2}} = preview
 *   kindred_moderation_warning   — UTILITY, no params
 *   kindred_weekly_digest        — UTILITY, {{1}} = new matches, {{2}} = pending likes, {{3}} = top shared interest
 *   kindred_nudge_quiet_match    — UTILITY, {{1}} = match partner's first name
 *   kindred_nudge_return         — UTILITY, no params
 *   kindred_nudge_pending_likes  — UTILITY, {{1}} = pending like count
 *
 * Failures never throw: a WhatsApp outage must not break a user-facing
 * request. 5xx responses are retried once after 2 seconds, then logged.
 */

export type WhatsappNotificationType =
  | "new_match"
  | "new_message"
  | "moderation_warning"
  | "weekly_digest"
  | "nudge_quiet_match"
  | "nudge_return"
  | "nudge_pending_likes";

export type SendOtpPayload = {
  phoneNumber: string;
  code: string;
};

export type SendNotificationPayload = {
  type: WhatsappNotificationType;
  recipientPhone: string;
  params: Record<string, string>;
};

export type SendResult = { ok: boolean; stubbed: boolean };

const WHATSAPP_API_BASE = "https://graph.facebook.com/v19.0";
const RETRY_DELAY_MS = 2000;

function getConfig() {
  return {
    token: process.env.WHATSAPP_API_TOKEN ?? "",
    phoneNumberId: process.env.WHATSAPP_PHONE_NUMBER_ID ?? "",
    businessAccountId: process.env.WHATSAPP_BUSINESS_ACCOUNT_ID ?? "",
  };
}

function isConfigured(): boolean {
  const { token, phoneNumberId } = getConfig();
  return Boolean(token && phoneNumberId);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * POSTs a template message to the Cloud API. Retries once after 2s on a 5xx
 * response, then gives up. Never throws.
 */
async function postMessage(
  body: Record<string, unknown>,
  label: string
): Promise<SendResult> {
  const { token, phoneNumberId } = getConfig();
  const url = `${WHATSAPP_API_BASE}/${phoneNumberId}/messages`;

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
      });

      if (response.ok) return { ok: true, stubbed: false };

      const errorText = await response.text();

      // 4xx = our fault (bad template, bad number) — retrying won't help
      if (response.status < 500) {
        console.error(`[WhatsApp] ${label} rejected (${response.status}):`, errorText);
        return { ok: false, stubbed: false };
      }

      console.warn(
        `[WhatsApp] ${label} got ${response.status} (attempt ${attempt + 1}/2):`,
        errorText
      );
    } catch (error) {
      console.warn(`[WhatsApp] ${label} network error (attempt ${attempt + 1}/2):`, error);
    }

    if (attempt === 0) await sleep(RETRY_DELAY_MS);
  }

  console.error(`[WhatsApp] ${label} failed after retry — giving up silently.`);
  return { ok: false, stubbed: false };
}

/**
 * Sends a 6-digit OTP via the kindred_otp AUTHENTICATION template.
 * Body {{1}} = code; the copy-code button also receives the code.
 */
export async function sendOtp(payload: SendOtpPayload): Promise<SendResult> {
  const body = {
    messaging_product: "whatsapp",
    to: payload.phoneNumber,
    type: "template",
    template: {
      name: "kindred_otp",
      language: { code: "en" },
      components: [
        {
          type: "body",
          parameters: [{ type: "text", text: payload.code }],
        },
        {
          type: "button",
          sub_type: "url",
          index: "0",
          parameters: [{ type: "text", text: payload.code }],
        },
      ],
    },
  };

  if (!isConfigured()) {
    console.log(`[WhatsApp STUB] OTP for ${payload.phoneNumber}: ${payload.code}`);
    console.log("[WhatsApp STUB] Request body:", JSON.stringify(body, null, 2));
    return { ok: true, stubbed: true };
  }

  return postMessage(body, "sendOtp");
}

const NOTIFICATION_TEMPLATES: Record<WhatsappNotificationType, string> = {
  new_match: "kindred_new_match",
  new_message: "kindred_new_message",
  moderation_warning: "kindred_moderation_warning",
  weekly_digest: "kindred_weekly_digest",
  nudge_quiet_match: "kindred_nudge_quiet_match",
  nudge_return: "kindred_nudge_return",
  nudge_pending_likes: "kindred_nudge_pending_likes",
};

/**
 * Maps the caller's named params to the positional {{n}} variables each
 * approved template expects. Extra keys (e.g. matchId used for deep links
 * elsewhere) are ignored.
 */
function templateBodyParams(payload: SendNotificationPayload): string[] {
  switch (payload.type) {
    case "new_match":
      return [payload.params.matchedUserName ?? payload.params.name ?? "Someone"];
    case "new_message":
      return [
        payload.params.senderName ?? "Your match",
        (payload.params.preview ?? "").slice(0, 30),
      ];
    case "moderation_warning":
      return [];
    case "weekly_digest":
      return [
        payload.params.newMatchCount ?? "0",
        payload.params.pendingLikeCount ?? "0",
        payload.params.topInterestMatch ?? "shared interests",
      ];
    case "nudge_quiet_match":
      return [payload.params.partnerName ?? "your match"];
    case "nudge_return":
      return [];
    case "nudge_pending_likes":
      return [payload.params.count ?? "0"];
  }
}

/**
 * Sends a notification via a pre-approved WhatsApp template message.
 * Logs the full request body when credentials are missing (dev stub).
 */
export async function sendNotification(
  payload: SendNotificationPayload
): Promise<SendResult> {
  const templateName = NOTIFICATION_TEMPLATES[payload.type];
  const bodyParams = templateBodyParams(payload);

  const body = {
    messaging_product: "whatsapp",
    to: payload.recipientPhone,
    type: "template",
    template: {
      name: templateName,
      language: { code: "en" },
      components:
        bodyParams.length > 0
          ? [
              {
                type: "body",
                parameters: bodyParams.map((text) => ({ type: "text", text })),
              },
            ]
          : [],
    },
  };

  if (!isConfigured()) {
    console.log(
      `[WhatsApp STUB] Notification "${payload.type}" to ${payload.recipientPhone}`
    );
    console.log("[WhatsApp STUB] Request body:", JSON.stringify(body, null, 2));
    return { ok: true, stubbed: true };
  }

  return postMessage(body, `sendNotification(${payload.type})`);
}

export const whatsappService = {
  sendOtp,
  sendNotification,
};
