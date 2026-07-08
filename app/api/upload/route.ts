import { NextResponse } from "next/server";
import { cloudinaryService } from "@/services/cloudinary";
import { requireAuth } from "@/lib/session";

const LIMITS = {
  image: {
    maxSize: 5 * 1024 * 1024,
    mimeTypes: ["image/jpeg", "image/png", "image/webp"],
    folder: "photos",
  },
  video: {
    maxSize: 20 * 1024 * 1024,
    mimeTypes: ["video/mp4", "video/webm", "video/quicktime"],
    folder: "videos",
  },
  audio: {
    maxSize: 10 * 1024 * 1024,
    mimeTypes: ["audio/webm", "audio/mp4", "audio/mpeg", "audio/ogg", "video/webm"],
    folder: "voice-notes",
  },
} as const;

type UploadType = keyof typeof LIMITS;

export async function POST(request: Request) {
  const session = await requireAuth();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const formData = await request.formData();
    const file = formData.get("file") as File | null;
    const rawType = (formData.get("type") as string) ?? "image";

    if (!file) {
      return NextResponse.json({ error: "No file provided" }, { status: 400 });
    }

    if (!(rawType in LIMITS)) {
      return NextResponse.json({ error: "Invalid upload type" }, { status: 400 });
    }

    const type = rawType as UploadType;
    const { maxSize, mimeTypes, folder } = LIMITS[type];

    // MediaRecorder may report "audio/webm;codecs=opus" — compare the base type
    const baseMime = file.type.split(";")[0];
    if (!(mimeTypes as readonly string[]).includes(baseMime)) {
      return NextResponse.json(
        { error: `Invalid file type: ${file.type}` },
        { status: 400 }
      );
    }

    if (file.size > maxSize) {
      return NextResponse.json({ error: "File too large" }, { status: 400 });
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const result = await cloudinaryService.uploadMedia(
      buffer,
      `${folder}/${session.user.id}`,
      type
    );

    return NextResponse.json({
      url: result.url,
      publicId: result.publicId,
      stubbed: result.stubbed,
    });
  } catch (error) {
    console.error("[upload]", error);
    return NextResponse.json({ error: "Upload failed" }, { status: 500 });
  }
}
