"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { io, Socket } from "socket.io-client";
import type { ChatMessage } from "@/types/chat";

const SOCKET_URL =
  process.env.NEXT_PUBLIC_SOCKET_URL ?? "http://localhost:3001";

type UseChatSocketArgs = {
  matchId: string;
  onMessage: (message: ChatMessage) => void;
  onRead: (payload: { messageIds: string[]; readAt: string }) => void;
  onTyping: (payload: { userId: string; isTyping: boolean }) => void;
  onHandoffUpdate?: (payload: { bothConsented: boolean }) => void;
  onUnmatched?: () => void;
};

export function useChatSocket({
  matchId,
  onMessage,
  onRead,
  onTyping,
  onHandoffUpdate,
  onUnmatched,
}: UseChatSocketArgs) {
  const socketRef = useRef<Socket | null>(null);
  const [connected, setConnected] = useState(false);

  // Keep latest callbacks without re-creating the socket
  const handlers = useRef({ onMessage, onRead, onTyping, onHandoffUpdate, onUnmatched });
  handlers.current = { onMessage, onRead, onTyping, onHandoffUpdate, onUnmatched };

  useEffect(() => {
    let cancelled = false;
    let socket: Socket | null = null;

    async function connect() {
      const res = await fetch("/api/socket-token");
      if (!res.ok || cancelled) return;
      const { token } = await res.json();

      socket = io(SOCKET_URL, {
        auth: { token },
        transports: ["websocket", "polling"],
      });
      socketRef.current = socket;

      socket.on("connect", () => {
        setConnected(true);
        socket!.emit("join_match", { matchId });
      });

      socket.on("disconnect", () => setConnected(false));

      socket.on("message_new", (msg: ChatMessage) => {
        if (msg.matchId === matchId) handlers.current.onMessage(msg);
      });

      socket.on(
        "message_read",
        (payload: { matchId: string; messageIds: string[]; readAt: string }) => {
          if (payload.matchId === matchId) handlers.current.onRead(payload);
        }
      );

      socket.on(
        "typing",
        (payload: { matchId: string; userId: string; isTyping: boolean }) => {
          if (payload.matchId === matchId) handlers.current.onTyping(payload);
        }
      );

      socket.on("handoff:consented", (payload: { matchId: string }) => {
        if (payload.matchId === matchId) {
          handlers.current.onHandoffUpdate?.({ bothConsented: false });
        }
      });

      socket.on("handoff:both_consented", (payload: { matchId: string }) => {
        if (payload.matchId === matchId) {
          handlers.current.onHandoffUpdate?.({ bothConsented: true });
        }
      });

      socket.on("match:unmatched", (payload: { matchId: string }) => {
        if (payload.matchId === matchId) {
          handlers.current.onUnmatched?.();
        }
      });
    }

    connect();

    return () => {
      cancelled = true;
      if (socket) {
        socket.emit("leave_match", { matchId });
        socket.disconnect();
      }
      socketRef.current = null;
    };
  }, [matchId]);

  const sendMessage = useCallback(
    (content: string, type: "TEXT" | "VOICE" | "VIDEO" = "TEXT") => {
      socketRef.current?.emit("send_message", { matchId, content, type });
    },
    [matchId]
  );

  const sendTyping = useCallback(
    (isTyping: boolean) => {
      socketRef.current?.emit("typing", { matchId, isTyping });
    },
    [matchId]
  );

  const markRead = useCallback(
    (messageIds: string[]) => {
      if (messageIds.length === 0) return;
      socketRef.current?.emit("mark_read", { matchId, messageIds });
    },
    [matchId]
  );

  return { connected, sendMessage, sendTyping, markRead };
}
