"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import type { ChatMessage } from "@/types/chat";
import { useChatSocket } from "./use-chat-socket";
import { MessageList } from "./message-list";
import { MediaRecorderPanel } from "./media-recorder-panel";
import { IcebreakerChips } from "./icebreaker-chips";
import { CompatibilityGame } from "./compatibility-game";
import { WhatsappHandoffButton } from "./whatsapp-handoff-button";
import { ChatMenu } from "./chat-menu";

type Props = {
  matchId: string;
  currentUserId: string;
  otherUser: { id: string; name: string; photo: string | null };
  initialMessages: ChatMessage[];
  icebreakers: { id: string; prompt: string; status: string }[];
  premiumUserIds?: string[];
};

export function ChatClient({
  matchId,
  currentUserId,
  otherUser,
  initialMessages,
  icebreakers,
  premiumUserIds = [],
}: Props) {
  const router = useRouter();
  const [messages, setMessages] = useState<ChatMessage[]>(initialMessages);
  const [input, setInput] = useState("");
  const [otherTyping, setOtherTyping] = useState(false);
  const [recorderMode, setRecorderMode] = useState<"voice" | "video" | null>(null);
  const [gameOpen, setGameOpen] = useState(false);
  const [icebreakersDismissed, setIcebreakersDismissed] = useState(false);
  const [handoffRefresh, setHandoffRefresh] = useState(0);
  const [unmatched, setUnmatched] = useState(false);
  const typingTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastTypingSent = useRef(0);

  const onMessage = useCallback((msg: ChatMessage) => {
    setMessages((prev) =>
      prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]
    );
  }, []);

  const onRead = useCallback(
    ({ messageIds, readAt }: { messageIds: string[]; readAt: string }) => {
      const ids = new Set(messageIds);
      setMessages((prev) =>
        prev.map((m) => (ids.has(m.id) && !m.readAt ? { ...m, readAt } : m))
      );
    },
    []
  );

  const onTyping = useCallback(
    ({ userId, isTyping }: { userId: string; isTyping: boolean }) => {
      if (userId !== currentUserId) setOtherTyping(isTyping);
    },
    [currentUserId]
  );

  const onHandoffUpdate = useCallback(() => {
    setHandoffRefresh((n) => n + 1);
  }, []);

  const onUnmatched = useCallback(() => {
    setUnmatched(true);
  }, []);

  const { connected, sendMessage, sendTyping, markRead } = useChatSocket({
    matchId,
    onMessage,
    onRead,
    onTyping,
    onHandoffUpdate,
    onUnmatched,
  });

  // Mark incoming messages read while the tab is focused
  useEffect(() => {
    function markUnread() {
      if (document.visibilityState !== "visible") return;
      const unread = messages
        .filter((m) => m.senderId !== currentUserId && !m.readAt)
        .map((m) => m.id);
      markRead(unread);
    }
    markUnread();
    document.addEventListener("visibilitychange", markUnread);
    window.addEventListener("focus", markUnread);
    return () => {
      document.removeEventListener("visibilitychange", markUnread);
      window.removeEventListener("focus", markUnread);
    };
  }, [messages, currentUserId, markRead]);

  function handleInputChange(value: string) {
    setInput(value);

    // Debounced typing indicator: emit at most every 2s, auto-clear after 2.5s idle
    const now = Date.now();
    if (now - lastTypingSent.current > 2000) {
      sendTyping(true);
      lastTypingSent.current = now;
    }
    if (typingTimeout.current) clearTimeout(typingTimeout.current);
    typingTimeout.current = setTimeout(() => sendTyping(false), 2500);
  }

  function handleSendText(text?: string) {
    const content = (text ?? input).trim();
    if (!content) return;
    sendMessage(content, "TEXT");
    setInput("");
    sendTyping(false);
  }

  function handleMediaUploaded(url: string, type: "VOICE" | "VIDEO") {
    sendMessage(url, type);
    setRecorderMode(null);
  }

  const hasOrganicMessages = messages.length >= 2;
  const showIcebreakers =
    !icebreakersDismissed && !hasOrganicMessages && icebreakers.length > 0;

  // A/B tracking: one impression per chat mount while chips are visible
  const impressionSent = useRef(false);
  useEffect(() => {
    if (!showIcebreakers || impressionSent.current) return;
    impressionSent.current = true;
    void fetch("/api/analytics/icebreaker/impression", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ matchId }),
    }).catch(() => {});
  }, [showIcebreakers, matchId]);

  function trackIcebreakerTap(icebreakerId: string) {
    void fetch("/api/analytics/icebreaker/tap", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ icebreakerId }),
    }).catch(() => {});
  }

  if (unmatched) {
    return (
      <div className="flex flex-col items-center justify-center h-screen bg-white px-4 text-center">
        <div className="text-5xl mb-4">💔</div>
        <h2 className="text-xl font-bold text-gray-800">
          This match has ended
        </h2>
        <p className="text-gray-500 mt-2 text-sm">
          The conversation is no longer available.
        </p>
        <button
          onClick={() => {
            router.push("/matches");
            router.refresh();
          }}
          className="mt-6 bg-rose-500 text-white font-semibold rounded-xl px-6 py-3"
        >
          Back to matches
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-screen bg-white max-w-lg mx-auto">
      {/* Header */}
      <header className="flex items-center gap-3 px-4 py-3 border-b border-gray-100 bg-white">
        <Link href="/matches" className="text-gray-400 text-xl" aria-label="Back">
          ←
        </Link>
        {otherUser.photo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={otherUser.photo}
            alt={otherUser.name}
            className="w-10 h-10 rounded-full object-cover"
          />
        ) : (
          <div className="w-10 h-10 rounded-full bg-rose-100" />
        )}
        <div className="flex-1 min-w-0">
          <h1 className="font-semibold text-gray-800 truncate">{otherUser.name}</h1>
          <p className="text-xs text-gray-400">
            {connected ? "Connected" : "Connecting…"}
          </p>
        </div>
        <button
          onClick={() => setGameOpen(true)}
          className="px-3 py-1.5 text-xs bg-rose-50 text-rose-600 rounded-full font-medium hover:bg-rose-100 flex-shrink-0"
          title="Play compatibility game"
        >
          🎮
        </button>
        <WhatsappHandoffButton
          matchId={matchId}
          otherName={otherUser.name}
          refreshSignal={handoffRefresh}
        />
        <ChatMenu
          matchId={matchId}
          otherUserId={otherUser.id}
          otherName={otherUser.name}
        />
      </header>

      {/* Messages */}
      <MessageList
        messages={messages}
        currentUserId={currentUserId}
        otherName={otherUser.name}
        typing={otherTyping}
        premiumUserIds={premiumUserIds}
      />

      {/* Icebreakers */}
      {showIcebreakers && (
        <IcebreakerChips
          prompts={icebreakers}
          onUse={(prompt, id) => {
            trackIcebreakerTap(id);
            setInput(prompt);
          }}
          onSend={(prompt, id) => {
            trackIcebreakerTap(id);
            handleSendText(prompt);
          }}
          onDismiss={() => setIcebreakersDismissed(true)}
        />
      )}

      {/* Recorder panel */}
      {recorderMode && (
        <MediaRecorderPanel
          mode={recorderMode}
          onUploaded={handleMediaUploaded}
          onCancel={() => setRecorderMode(null)}
        />
      )}

      {/* Input bar */}
      {!recorderMode && (
        <div className="flex items-center gap-2 px-4 py-3 border-t border-gray-100 bg-white">
          <button
            onClick={() => setRecorderMode("voice")}
            className="w-10 h-10 rounded-full bg-gray-50 flex items-center justify-center text-lg hover:bg-rose-50"
            title="Record voice note"
            aria-label="Record voice note"
          >
            🎤
          </button>
          <button
            onClick={() => setRecorderMode("video")}
            className="w-10 h-10 rounded-full bg-gray-50 flex items-center justify-center text-lg hover:bg-rose-50"
            title="Record video clip"
            aria-label="Record video clip"
          >
            🎬
          </button>
          <input
            value={input}
            onChange={(e) => handleInputChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                handleSendText();
              }
            }}
            placeholder="Type a message…"
            className="flex-1 rounded-full border border-gray-200 px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-rose-400"
          />
          <button
            onClick={() => handleSendText()}
            disabled={!input.trim()}
            className="w-10 h-10 rounded-full bg-rose-500 text-white flex items-center justify-center disabled:opacity-40"
            aria-label="Send"
          >
            ➤
          </button>
        </div>
      )}

      {/* Compatibility game modal */}
      <CompatibilityGame
        matchId={matchId}
        otherName={otherUser.name}
        open={gameOpen}
        onClose={() => setGameOpen(false)}
      />
    </div>
  );
}
