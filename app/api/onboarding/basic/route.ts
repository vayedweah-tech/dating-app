import { NextResponse } from "next/server";
import { Gender, GenderPreference } from "@prisma/client";
import { z } from "zod";
import { geocodeCity } from "@/lib/geocode";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/session";

const schema = z.object({
  name: z.string().min(2).max(50),
  gender: z.enum(["MALE", "FEMALE", "NON_BINARY", "OTHER"]),
  genderPreferences: z
    .array(z.enum(["MALE", "FEMALE", "NON_BINARY", "OTHER", "EVERYONE"]))
    .min(1),
  city: z.string().min(2).max(100),
  bio: z.string().max(150),
});

export async function POST(request: Request) {
  const session = await requireAuth();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await request.json();
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid data", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const { name, gender, genderPreferences, city, bio } = parsed.data;
    const geo = await geocodeCity(city);

    await prisma.user.update({
      where: { id: session.user.id },
      data: {
        gender: gender as Gender,
        genderPreference: genderPreferences[0] as GenderPreference,
        genderPreferences: genderPreferences as GenderPreference[],
      },
    });

    const profile = await prisma.profile.upsert({
      where: { userId: session.user.id },
      create: {
        userId: session.user.id,
        name,
        bio,
        city,
        latitude: geo?.latitude ?? null,
        longitude: geo?.longitude ?? null,
        onboardingStep: 1,
        photos: [],
      },
      update: {
        name,
        bio,
        city,
        latitude: geo?.latitude ?? null,
        longitude: geo?.longitude ?? null,
        onboardingStep: 1,
      },
    });

    return NextResponse.json({ ok: true, step: profile.onboardingStep, geo });
  } catch (error) {
    console.error("[onboarding/basic]", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
