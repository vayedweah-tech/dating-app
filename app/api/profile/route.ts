import { NextResponse } from "next/server";
import { VerifiedStatus } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/session";
import { canonicalMediaUrls, signMediaUrls } from "@/services/cloudinary";

const GENDER_PREF_VALUES = [
  "MALE",
  "FEMALE",
  "NON_BINARY",
  "OTHER",
  "EVERYONE",
] as const;

const updateSchema = z.object({
  bio: z.string().max(150).optional(),
  photos: z.array(z.string().url()).min(2).max(6).optional(),
  searchRadiusKm: z.number().int().min(5).max(500).optional(),
  genderPreferences: z.array(z.enum(GENDER_PREF_VALUES)).min(1).optional(),
});

export async function GET() {
  const session = await requireAuth();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    include: { profile: true },
  });

  if (!user?.profile) {
    return NextResponse.json({ error: "Profile not found" }, { status: 404 });
  }

  return NextResponse.json({
    name: user.profile.name,
    bio: user.profile.bio ?? "",
    photos: signMediaUrls(user.profile.photos),
    searchRadiusKm: user.profile.searchRadiusKm,
    genderPreferences: user.genderPreferences,
    verifiedStatus: user.verifiedStatus,
  });
}

export async function PUT(request: Request) {
  const session = await requireAuth();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json();
  const parsed = updateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid data" },
      { status: 400 }
    );
  }

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    include: { profile: true },
  });
  if (!user?.profile) {
    return NextResponse.json({ error: "Profile not found" }, { status: 404 });
  }

  const { bio, searchRadiusKm, genderPreferences } = parsed.data;
  // Clients may echo back signed URLs — persist the canonical form so
  // comparison and storage don't depend on expiring signatures.
  const photos =
    parsed.data.photos !== undefined
      ? canonicalMediaUrls(parsed.data.photos)
      : undefined;

  // Photo changes require the profile to be re-verified by an admin.
  const photosChanged =
    photos !== undefined &&
    JSON.stringify(photos) !== JSON.stringify(user.profile.photos);

  await prisma.$transaction([
    prisma.profile.update({
      where: { userId: user.id },
      data: {
        ...(bio !== undefined && { bio }),
        ...(photos !== undefined && { photos }),
        ...(searchRadiusKm !== undefined && { searchRadiusKm }),
      },
    }),
    prisma.user.update({
      where: { id: user.id },
      data: {
        ...(genderPreferences !== undefined && { genderPreferences }),
        ...(photosChanged && { verifiedStatus: VerifiedStatus.PENDING }),
      },
    }),
  ]);

  return NextResponse.json({
    ok: true,
    reVerificationRequired: photosChanged,
  });
}
