import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/session";
import {
  whatsappService,
  type WhatsappNotificationType,
} from "@/services/whatsapp";

/**
 * POST /api/admin/whatsapp-test — admin-only smoke test for WhatsApp
 * credentials. Sends any of the templates to an arbitrary number
 * without needing a real user flow. Stubs to console when the token is
 * empty, like all other WhatsApp sends.
 */

const bodySchema = z.object({
  phoneNumber: z
    .string()
    .regex(/^\+?[1-9]\d{6,14}$/, "Must be an E.164 phone number"),
  template: z.enum([
    "otp",
    "new_match",
    "new_message",
    "moderation_warning",
    "weekly_digest",
    "nudge_quiet_match",
    "nudge_return",
    "nudge_pending_likes",
  ]),
});

// Sample params so each template renders with realistic content
const SAMPLE_PARAMS: Record<
  Exclude<z.infer<typeof bodySchema>["template"], "otp">,
  Record<string, string>
> = {
  new_match: { matchedUserName: "Test Match" },
  new_message: { senderName: "Test Sender", preview: "This is a test message preview" },
  moderation_warning: {},
  weekly_digest: { newMatchCount: "2", pendingLikeCount: "5", topInterestMatch: "Hiking" },
  nudge_quiet_match: { partnerName: "Riya" },
  nudge_return: {},
  nudge_pending_likes: { count: "4" },
};

export async function POST(req: NextRequest) {
  const session = await requireAdmin();
  if (!session) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid request" },
      { status: 400 }
    );
  }

  const { phoneNumber, template } = parsed.data;

  const result =
    template === "otp"
      ? await whatsappService.sendOtp({ phoneNumber, code: "123456" })
      : await whatsappService.sendNotification({
          type: template as WhatsappNotificationType,
          recipientPhone: phoneNumber,
          params: SAMPLE_PARAMS[template],
        });

  return NextResponse.json({ template, phoneNumber, ...result });
}
