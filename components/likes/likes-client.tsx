"use client";

import { useCallback, useEffect, useState } from "react";
import { MatchModal } from "@/components/discover/match-modal";
import { UpgradeModal } from "@/components/premium/upgrade-modal";

type LikeProfile = {
  userId: string;
  name: string;
  age: number;
  city: string | null;
  bio: string | null;
  photos: string[];
  sharedInterests: string[];
  matchScore: number;
};

type LikesResponse = {
  premium: boolean;
  count: number;
  profiles?: LikeProfile[];
};

type MatchData = {
  matchId: string;
  theirName: string;
  theirPhoto: string | null;
  myPhoto: string | null;
};

export function LikesClient() {
  const [data, setData] = useState<LikesResponse | null>(null);
  const [upgradeOpen, setUpgradeOpen] = useState(false);
  const [matchData, setMatchData] = useState<MatchData | null>(null);
  const [responding, setResponding] = useState<string | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const res = await fetch("/api/likes");
    if (res.ok) setData(await res.json());
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function respond(profile: LikeProfile, direction: "LIKE" | "PASS") {
    setResponding(profile.userId);
    setError("");
    const res = await fetch("/api/likes/respond", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId: profile.userId, direction }),
    });
    const json = await res.json();
    setResponding(null);

    if (!res.ok) {
      setError(json.error ?? "Something went wrong");
      return;
    }

    setData((prev) =>
      prev
        ? {
            ...prev,
            count: prev.count - 1,
            profiles: prev.profiles?.filter((p) => p.userId !== profile.userId),
          }
        : prev
    );

    if (json.matched) {
      setMatchData({
        matchId: json.matchId,
        theirName: json.matchedUser?.name ?? profile.name,
        theirPhoto: json.matchedUser?.photo ?? null,
        myPhoto: json.myPhoto ?? null,
      });
    }
  }

  if (!data) {
    return <p className="text-gray-400 animate-pulse py-12 text-center">Loading…</p>;
  }

  if (data.count === 0) {
    return (
      <div className="text-center py-20 px-4">
        <div className="text-5xl mb-4">💌</div>
        <h2 className="text-lg font-bold text-gray-800">No likes yet</h2>
        <p className="text-gray-500 mt-2 text-sm">
          When someone likes you, they&apos;ll show up here.
        </p>
      </div>
    );
  }

  // FREE: count + blurred placeholders + upgrade CTA
  if (!data.premium) {
    return (
      <div className="px-4">
        <p className="text-center text-gray-700 font-semibold my-4">
          {data.count} {data.count === 1 ? "person likes" : "people like"} you 👀
        </p>
        <div className="grid grid-cols-2 gap-3">
          {Array.from({ length: Math.min(data.count, 6) }).map((_, i) => (
            <div
              key={i}
              className="relative aspect-[3/4] rounded-2xl overflow-hidden bg-gradient-to-br from-rose-200 via-rose-300 to-amber-200"
            >
              <div className="absolute inset-0 backdrop-blur-2xl bg-white/30" />
              <div className="absolute inset-0 flex items-center justify-center text-4xl">
                🔒
              </div>
            </div>
          ))}
        </div>
        <button
          onClick={() => setUpgradeOpen(true)}
          className="w-full mt-6 bg-gradient-to-r from-rose-500 to-amber-500 hover:from-rose-600 hover:to-amber-600 text-white font-bold rounded-xl py-3.5"
        >
          See who liked you — Upgrade
        </button>

        <UpgradeModal
          open={upgradeOpen}
          onClose={() => setUpgradeOpen(false)}
          headline="See everyone who liked you"
        />
      </div>
    );
  }

  // PREMIUM: full cards, like back / pass without consuming swipe credits
  return (
    <div className="px-4">
      {error && (
        <p className="text-sm text-red-600 bg-red-50 rounded-lg px-3 py-2 my-3">
          {error}
        </p>
      )}
      <p className="text-center text-gray-500 text-sm my-4">
        {data.count} {data.count === 1 ? "person is" : "people are"} waiting for you
      </p>

      <div className="grid grid-cols-2 gap-3">
        {data.profiles?.map((p) => (
          <div
            key={p.userId}
            className="relative aspect-[3/4] rounded-2xl overflow-hidden bg-gray-900 shadow"
          >
            {p.photos[0] ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={p.photos[0]}
                alt={p.name}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full bg-gray-300" />
            )}
            <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/80 to-transparent p-3 pt-10">
              <p className="text-white font-bold text-sm">
                {p.name}
                {p.age > 0 && `, ${p.age}`}
              </p>
              {p.sharedInterests.length > 0 && (
                <p className="text-white/70 text-[10px] truncate">
                  {p.sharedInterests.slice(0, 3).join(" · ")}
                </p>
              )}
              <div className="flex gap-2 mt-2">
                <button
                  onClick={() => respond(p, "PASS")}
                  disabled={responding === p.userId}
                  className="flex-1 bg-white/20 backdrop-blur text-white rounded-full py-1.5 text-sm disabled:opacity-50"
                  aria-label={`Pass on ${p.name}`}
                >
                  ✕
                </button>
                <button
                  onClick={() => respond(p, "LIKE")}
                  disabled={responding === p.userId}
                  className="flex-1 bg-rose-500 text-white rounded-full py-1.5 text-sm disabled:opacity-50"
                  aria-label={`Like ${p.name} back`}
                >
                  ♥
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>

      <MatchModal
        open={!!matchData}
        matchId={matchData?.matchId ?? ""}
        myPhoto={matchData?.myPhoto ?? null}
        theirPhoto={matchData?.theirPhoto ?? null}
        theirName={matchData?.theirName ?? ""}
        onDismiss={() => setMatchData(null)}
      />
    </div>
  );
}
