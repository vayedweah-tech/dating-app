import { NextResponse } from "next/server";
import { getToken } from "next-auth/jwt";
import { encode } from "next-auth/jwt";
import type { NextRequest } from "next/server";

/**
 * Issues a short-lived JWT the Socket.io server can verify with the same
 * NEXTAUTH_SECRET. The browser can't read the httpOnly session cookie, so
 * this endpoint re-encodes the session token for the socket handshake.
 */
export async function GET(request: NextRequest) {
  const token = await getToken({ req: request });

  if (!token?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const socketToken = await encode({
    token: {
      id: token.id,
      role: token.role,
      verifiedStatus: token.verifiedStatus,
    },
    secret: process.env.NEXTAUTH_SECRET!,
    maxAge: 60 * 60, // 1 hour
  });

  return NextResponse.json({ token: socketToken });
}
