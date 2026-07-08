import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { generateOtpCode, getOtpExpiry } from "@/lib/otp";
import { normalizePhoneNumber, rateLimit } from "@/lib/rate-limit";
import { sendOtpSchema } from "@/lib/validations/auth";
import { whatsappService } from "@/services/whatsapp";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = sendOtpSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid phone number", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const phoneNumber = normalizePhoneNumber(parsed.data.phoneNumber);

    const ip =
      request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
      "unknown";
    const limit = rateLimit(`otp:${ip}:${phoneNumber}`, 3, 15 * 60 * 1000);

    if (!limit.success) {
      return NextResponse.json(
        { error: "Too many OTP requests. Please try again later." },
        { status: 429 }
      );
    }

    const code = generateOtpCode();
    const expiresAt = getOtpExpiry(10);

    await prisma.whatsappOtp.create({
      data: {
        phoneNumber,
        code,
        expiresAt,
      },
    });

    const result = await whatsappService.sendOtp({ phoneNumber, code });

    if (!result.ok) {
      return NextResponse.json(
        { error: "Failed to send OTP. Please try again." },
        { status: 502 }
      );
    }

    return NextResponse.json({
      ok: true,
      message: result.stubbed
        ? "OTP sent (dev mode — check server console)"
        : "OTP sent to your WhatsApp",
      stubbed: result.stubbed,
    });
  } catch (error) {
    console.error("[send-otp]", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
