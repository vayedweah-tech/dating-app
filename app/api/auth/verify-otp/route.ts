import { NextResponse } from "next/server";
import { Gender, GenderPreference } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { isAtLeast18, parseDob } from "@/lib/age";
import { generateAuthToken } from "@/lib/otp";
import { normalizePhoneNumber, rateLimit } from "@/lib/rate-limit";
import { verifyOtpSchema } from "@/lib/validations/auth";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = verifyOtpSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid request", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const phoneNumber = normalizePhoneNumber(parsed.data.phoneNumber);
    const { code, dob, gender, genderPreference, referralCode } = parsed.data;

    const ip =
      request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
      "unknown";
    const limit = rateLimit(`verify:${ip}:${phoneNumber}`, 5, 15 * 60 * 1000);

    if (!limit.success) {
      return NextResponse.json(
        { error: "Too many verification attempts. Please try again later." },
        { status: 429 }
      );
    }

    const otpRecord = await prisma.whatsappOtp.findFirst({
      where: {
        phoneNumber,
        code,
        used: false,
        expiresAt: { gt: new Date() },
      },
      orderBy: { createdAt: "desc" },
    });

    if (!otpRecord) {
      return NextResponse.json(
        { error: "Invalid or expired OTP" },
        { status: 401 }
      );
    }

    let user = await prisma.user.findUnique({
      where: { whatsappNumber: phoneNumber },
      include: { profile: true },
    });

    let isNewUser = false;

    if (!user) {
      if (!dob || !gender || !genderPreference) {
        return NextResponse.json(
          {
            error: "New users must provide date of birth, gender, and preference",
            needsRegistration: true,
          },
          { status: 422 }
        );
      }

      const parsedDob = parseDob(dob);
      if (!parsedDob) {
        return NextResponse.json(
          { error: "Invalid date of birth" },
          { status: 400 }
        );
      }

      if (!isAtLeast18(parsedDob)) {
        return NextResponse.json(
          { error: "You must be at least 18 years old to use Kindred" },
          { status: 403 }
        );
      }

      // Attribute the signup to a referrer if a valid code was passed
      // (invalid codes are ignored silently — never block a signup)
      let referredById: string | null = null;
      if (referralCode) {
        const referrer = await prisma.user.findUnique({
          where: { referralCode: referralCode.toUpperCase() },
          select: { id: true },
        });
        referredById = referrer?.id ?? null;
      }

      user = await prisma.user.create({
        data: {
          whatsappNumber: phoneNumber,
          dob: parsedDob,
          gender: gender as Gender,
          genderPreference: genderPreference as GenderPreference,
          referredById,
        },
        include: { profile: true },
      });
      isNewUser = true;
    }

    const authToken = generateAuthToken();

    await prisma.whatsappOtp.update({
      where: { id: otpRecord.id },
      data: {
        used: true,
        authToken,
        expiresAt: new Date(Date.now() + 5 * 60 * 1000),
      },
    });

    const needsOnboarding = !user.profile;

    return NextResponse.json({
      ok: true,
      authToken,
      isNewUser,
      needsOnboarding,
    });
  } catch (error) {
    console.error("[verify-otp]", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
