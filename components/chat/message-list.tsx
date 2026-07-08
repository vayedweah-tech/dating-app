"use client";

import { useEffect, useRef, useState } from "react";
import type { ChatMessage } from "@/types/chat";

function relativeTime(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

function VoiceBubble({ url }: { url: string }) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);

  function toggle() {
    const audio = audioRef.current;
    if (!audio) return;
    if (playing) {
      audio.pause();
    } else {
      audio.play();
    }
  }

  return (
    <div className="flex items-center gap-3 min-w-[180px]">
      <audio
        ref={audioRef}
        src={url}
        preload="metadata"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => {
          setPlaying(false);
          setProgress(0);
        }}
        onTimeUpdate={(e) => {
          const a = e.currentTarget;
          if (a.duration) setProgress((a.currentTime / a.duration) * 100);
        }}
      />
      <button
        onClick={toggle}
        className="w-9 h-9 rounded-full bg-white/20 flex items-center justify-center text-sm flex-shrink-0"
        aria-label={playing ? "Pause" : "Play"}
      >
        {playing ? "❚❚" : "▶"}
      </button>
      <div className="flex-1 h-1.5 bg-white/20 rounded-full overflow-hidden">
        <div
          className="h-full bg-white/80 rounded-full transition-[width]"
          style={{ width: `${progress}%` }}
        />
      </div>
      <span className="text-xs opacity-70">🎤</span>
    </div>
  );
}

function VideoBubble({ url }: { url: string }) {
  const [expanded, setExpanded] = useState(false);

  return (
    <>
      <video
        src={url}
        className="rounded-lg max-w-[220px] max-h-[280px] cursor-pointer"
        onClick={() => setExpanded(true)}
        muted
        playsInline
        preload="metadata"
      />
      {expanded && (
        <div
          className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center p-4"
          onClick={() => setExpanded(false)}
        >
          <video
            src={url}
            controls
            autoPlay
            className="max-w-full max-h-full rounded-lg"
            onClick={(e) => e.stopPropagation()}
          />
          <button
            className="absolute top-4 right-4 text-white text-3xl"
            onClick={() => setExpanded(false)}
            aria-label="Close"
          >
            ×
          </button>
        </div>
      )}
    </>
  );
}

type Props = {
  messages: ChatMessage[];
  currentUserId: string;
  otherName: string;
  typing: boolean;
  /** User IDs with an active premium subscription (star badge on their bubbles). */
  premiumUserIds?: string[];
};

export function MessageList({
  messages,
  currentUserId,
  otherName,
  typing,
  premiumUserIds = [],
}: Props) {
  const premiumSet = new Set(premiumUserIds);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, typing]);

  return (
    <div className="flex-1 overflow-y-auto px-4 py-4 space-y-2">
      {messages.length === 0 && (
        <p className="text-center text-sm text-gray-400 py-8">
          Say hello — this is the start of your conversation.
        </p>
      )}

      {messages.map((msg) => {
        const mine = msg.senderId === currentUserId;
        return (
          <div
            key={msg.id}
            className={`flex ${mine ? "justify-end" : "justify-start"}`}
          >
            <div
              className={`max-w-[75%] rounded-2xl px-4 py-2.5 ${
                mine
                  ? "bg-rose-500 text-white rounded-br-md"
                  : "bg-gray-100 text-gray-800 rounded-bl-md"
              }`}
            >
              {msg.type === "TEXT" && (
                <p className="text-sm whitespace-pre-wrap break-words">
                  {msg.content}
                </p>
              )}
              {msg.type === "VOICE" && <VoiceBubble url={msg.content} />}
              {msg.type === "VIDEO" && <VideoBubble url={msg.content} />}

              <div
                className={`flex items-center gap-1 mt-1 text-[10px] ${
                  mine ? "text-white/70 justify-end" : "text-gray-400"
                }`}
              >
                {premiumSet.has(msg.senderId) && (
                  <span title="Premium member" aria-label="Premium member">
                    ⭐
                  </span>
                )}
                <span>{relativeTime(msg.sentAt)}</span>
                {mine && (
                  <span title={msg.readAt ? "Read" : "Sent"}>
                    {msg.readAt ? "✓✓" : "✓"}
                  </span>
                )}
              </div>
            </div>
          </div>
        );
      })}

      {typing && (
        <div className="flex justify-start">
          <div className="bg-gray-100 rounded-2xl rounded-bl-md px-4 py-2.5">
            <p className="text-sm text-gray-500 italic">
              {otherName} is typing
              <span className="animate-pulse">…</span>
            </p>
          </div>
        </div>
      )}

      <div ref={bottomRef} />
    </div>
  );
}
