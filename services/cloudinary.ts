import { v2 as cloudinary } from "cloudinary";

type UploadResult = {
  url: string;
  publicId: string;
  stubbed: boolean;
};

function isConfigured(): boolean {
  return Boolean(
    process.env.CLOUDINARY_CLOUD_NAME &&
      process.env.CLOUDINARY_API_KEY &&
      process.env.CLOUDINARY_API_SECRET
  );
}

function getCloudinary() {
  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
    secure: true,
  });
  return cloudinary;
}

export async function uploadMedia(
  buffer: Buffer,
  folder: string,
  resourceType: "image" | "video" | "audio" = "image"
): Promise<UploadResult> {
  const cloudinaryType = resourceType === "audio" ? "video" : resourceType;

  if (!isConfigured()) {
    const stubId = `stub_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    let stubUrl: string;
    if (resourceType === "audio") {
      stubUrl = `https://www.soundhelix.com/examples/mp3/SoundHelix-Song-${(Date.now() % 3) + 1}.mp3`;
    } else if (resourceType === "video") {
      stubUrl = `https://res.cloudinary.com/demo/video/upload/kindred/${folder}/${stubId}.mp4`;
    } else {
      stubUrl = `https://picsum.photos/seed/${stubId}/600/800`;
    }
    console.log(`[Cloudinary STUB] Uploaded ${resourceType} to ${folder}:`, stubUrl);
    return { url: stubUrl, publicId: stubId, stubbed: true };
  }

  const cld = getCloudinary();

  return new Promise((resolve, reject) => {
    const uploadStream = cld.uploader.upload_stream(
      {
        folder: `kindred/${folder}`,
        resource_type: cloudinaryType,
        type: "authenticated",
      },
      (error, result) => {
        if (error || !result) {
          reject(error ?? new Error("Upload failed"));
          return;
        }
        resolve({
          // Authenticated assets need a signed delivery URL to be viewable
          url: signMediaUrl(result.secure_url),
          publicId: result.public_id,
          stubbed: false,
        });
      }
    );
    uploadStream.end(buffer);
  });
}

/** Extracts the Cloudinary public ID from a delivery URL (null for non-Cloudinary/stub URLs). */
function publicIdFromUrl(url: string): string | null {
  const match = url.match(/\/upload\/(?:v\d+\/)?(.+?)(?:\.[a-z0-9]+)?$/i);
  return match ? match[1] : null;
}

const SIGNED_URL_TTL_SECONDS = 60 * 60;

/**
 * Converts a stored Cloudinary delivery URL into a signed URL (s--...--
 * signature component) so authenticated assets are never exposed as raw
 * public URLs. When CLOUDINARY_AUTH_TOKEN_KEY is set (Cloudinary's
 * token-based auth add-on), the URL also carries a 1-hour expiry token.
 *
 * Non-Cloudinary URLs (dev stubs) and URLs from other clouds pass through
 * unchanged. Never throws — on parse failure the original URL is returned.
 */
export function signMediaUrl(url: string): string {
  if (!url || !isConfigured()) return url;

  const cloudName = process.env.CLOUDINARY_CLOUD_NAME!;
  // https://res.cloudinary.com/<cloud>/<resource_type>/<delivery_type>/(s--sig--/)?(v123/)?<public_id>.<ext>
  // Existing signatures are stripped and the URL is re-signed fresh.
  const match = url.match(
    /^https?:\/\/res\.cloudinary\.com\/([^/]+)\/(image|video|raw)\/(upload|authenticated|private)\/(?:s--[\w-]+--\/)?(?:v(\d+)\/)?(.+?)(?:\.([a-z0-9]+))?$/i
  );
  if (!match || match[1] !== cloudName) return url;

  const [, , resourceType, , version, publicId, format] = match;

  try {
    const tokenKey = process.env.CLOUDINARY_AUTH_TOKEN_KEY;
    return getCloudinary().url(publicId, {
      resource_type: resourceType,
      type: "authenticated",
      sign_url: true,
      secure: true,
      ...(version ? { version } : {}),
      ...(format ? { format } : {}),
      ...(tokenKey
        ? { auth_token: { key: tokenKey, duration: SIGNED_URL_TTL_SECONDS } }
        : {}),
    });
  } catch (error) {
    console.warn("[Cloudinary] Failed to sign URL:", error);
    return url;
  }
}

export function signMediaUrls(urls: string[]): string[] {
  return urls.map(signMediaUrl);
}

/**
 * Strips the signature component and query params from a Cloudinary URL so
 * the canonical (unsigned) form is what gets persisted. Signing happens at
 * read time; storing signed URLs would embed soon-to-expire tokens in the DB.
 */
export function canonicalMediaUrl(url: string): string {
  if (!url || !url.includes("res.cloudinary.com")) return url;
  return url.replace(/\/s--[\w-]+--\//, "/").split("?")[0];
}

export function canonicalMediaUrls(urls: string[]): string[] {
  return urls.map(canonicalMediaUrl);
}

/**
 * Best-effort deletion of a user's media on account deletion.
 * Failures are logged, never thrown — DB deletion must not be blocked.
 */
export async function deleteMediaByUrls(urls: string[]): Promise<void> {
  const validUrls = urls.filter(Boolean);
  if (validUrls.length === 0) return;

  if (!isConfigured()) {
    console.log(`[Cloudinary STUB] Would delete ${validUrls.length} media asset(s).`);
    return;
  }

  const cld = getCloudinary();
  for (const url of validUrls) {
    const publicId = publicIdFromUrl(url);
    if (!publicId) continue;
    try {
      // Resource type is unknown from the URL alone; try image first, then video.
      const res = await cld.uploader.destroy(publicId, { type: "authenticated" });
      if (res.result !== "ok") {
        await cld.uploader.destroy(publicId, {
          resource_type: "video",
          type: "authenticated",
        });
      }
    } catch (error) {
      console.warn(`[Cloudinary] Failed to delete ${publicId}:`, error);
    }
  }
}

export const cloudinaryService = {
  uploadMedia,
  deleteMediaByUrls,
  signMediaUrl,
  signMediaUrls,
  canonicalMediaUrl,
  canonicalMediaUrls,
  isConfigured,
};
