/**
 * Emits a Socket.io event to a match room from a Next.js API route.
 * The socket server runs as a separate process, so we forward the event
 * over an internal HTTP endpoint authenticated with NEXTAUTH_SECRET.
 * Fire-and-forget: a failed emit never breaks the API response.
 */
export async function emitToMatch(
  matchId: string,
  event: string,
  payload: Record<string, unknown>
): Promise<void> {
  const socketUrl =
    process.env.SOCKET_SERVER_URL ??
    process.env.SOCKET_INTERNAL_URL ??
    "http://localhost:3001";
  try {
    await fetch(`${socketUrl}/internal/emit`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-internal-secret":
          process.env.INTERNAL_EMIT_SECRET ||
          process.env.NEXTAUTH_SECRET ||
          "",
      },
      body: JSON.stringify({ room: `match:${matchId}`, event, payload }),
    });
  } catch (error) {
    console.warn(`[socket-emit] Failed to emit ${event}:`, error);
  }
}
