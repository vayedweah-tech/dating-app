"use client";

import { useCallback, useEffect, useState } from "react";
import { SwipeCard, SwipeCandidate } from "./swipe-card";
import { MatchModal } from "./match-modal";
import { ReportModal } from "@/components/report/report-modal";
import { UpgradeModal } from "@/components/premium/upgrade-modal";

type MatchData = {
  matchId: string;
  myPhoto: string | null;
  theirPhoto: string | null;
  theirName: string;
};

export function DiscoverClient() {
  const [candidates, setCandidates] = useState<SwipeCandidate[]>([]);
  const [loading, setLoading] = useState(true);
  const [limitReached, setLimitReached] = useState(false);
  const [premium, setPremium] = useState(false);
  const [upgradeOpen, setUpgradeOpen] = useState(false);
  const [remaining, setRemaining] = useState<number | null>(50);
  const [swiping, setSwiping] = useState(false);
  const [matchData, setMatchData] = useState<MatchData | null>(null);
  const [reportTarget, setReportTarget] = useState<SwipeCandidate | null>(null);
  const [error, setError] = useState("");

  const loadCandidates = useCallback(async () => {
    setLoading(true);
    setError("");
    const res = await fetch("/api/discover");
    const data = await res.json();

    if (!res.ok) {
      setError(data.error ?? "Failed to load");
      setLoading(false);
      return;
    }

    setCandidates(data.candidates ?? []);
    setLimitReached(data.limitReached ?? false);
    setPremium(data.premium ?? false);
    setRemaining(data.remaining ?? null);
    if (data.limitReached) setUpgradeOpen(true);
    setLoading(false);
  }, []);

  useEffect(() => {
    loadCandidates();
  }, [loadCandidates]);

  async function handleSwipe(direction: "LIKE" | "PASS") {
    if (swiping || candidates.length === 0) return;

    const current = candidates[0];
    setSwiping(true);

    const res = await fetch("/api/swipes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ swipedId: current.userId, direction }),
    });
    const data = await res.json();

    if (!res.ok) {
      if (data.code === "SWIPE_LIMIT") {
        setLimitReached(true);
        setUpgradeOpen(true);
      } else {
        setError(data.error ?? "Swipe failed");
      }
      setSwiping(false);
      return;
    }

    setCandidates((prev) => prev.slice(1));
    setRemaining((r) => (r === null ? null : Math.max(0, r - 1)));

    if (data.matched) {
      setMatchData({
        matchId: data.matchId,
        myPhoto: data.myPhoto,
        theirPhoto: data.matchedUser.photo,
        theirName: data.matchedUser.name,
      });
    }

    setSwiping(false);
  }

  async function handleUndo() {
    const res = await fetch("/api/swipes/undo", { method: "POST" });
    const data = await res.json();

    if (!res.ok) {
      setError(data.error ?? "Undo failed");
      return;
    }

    await loadCandidates();
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-96">
        <div className="animate-pulse text-gray-400">Loading profiles…</div>
      </div>
    );
  }

  if (limitReached) {
    return (
      <div className="text-center py-16 px-4">
        <div className="text-5xl mb-4">🌙</div>
        <h2 className="text-xl font-bold text-gray-800">Come back tomorrow</h2>
        <p className="text-gray-500 mt-2">
          You&apos;ve used all 50 swipes for today. Rest up — new profiles await!
        </p>
        <button
          onClick={() => setUpgradeOpen(true)}
          className="mt-5 bg-gradient-to-r from-rose-500 to-amber-500 text-white font-bold rounded-xl px-6 py-3"
        >
          Get unlimited swipes ⭐
        </button>

        <UpgradeModal
          open={upgradeOpen}
          onClose={() => setUpgradeOpen(false)}
          headline="You're out of swipes for today"
        />
      </div>
    );
  }

  if (candidates.length === 0) {
    return (
      <div className="text-center py-16 px-4">
        <div className="text-5xl mb-4">🔍</div>
        <h2 className="text-xl font-bold text-gray-800">No more profiles</h2>
        <p className="text-gray-500 mt-2">
          Check back later for new people near you.
        </p>
        <button
          onClick={loadCandidates}
          className="mt-4 text-rose-600 font-medium hover:underline"
        >
          Refresh
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center">
      {error && (
        <p className="text-sm text-red-600 bg-red-50 rounded-lg px-3 py-2 mb-4 w-full max-w-sm">
          {error}
        </p>
      )}

      <p className="text-xs text-gray-400 mb-3">
        {premium || remaining === null
          ? "⭐ Unlimited swipes"
          : `${remaining} swipes left today`}
      </p>

      <div className="relative w-full max-w-sm h-[520px]">
        {candidates.slice(0, 2).map((candidate, idx) => (
          <SwipeCard
            key={candidate.userId}
            candidate={candidate}
            isTop={idx === 0}
            onSwipe={handleSwipe}
            onReport={() => setReportTarget(candidate)}
          />
        ))}
      </div>

      <div className="flex items-center justify-center gap-6 mt-6">
        <button
          onClick={() => handleSwipe("PASS")}
          disabled={swiping}
          className="w-14 h-14 rounded-full bg-white border-2 border-gray-200 flex items-center justify-center text-2xl shadow-md hover:border-red-300 hover:text-red-500 transition-colors disabled:opacity-50"
          aria-label="Pass"
        >
          ✕
        </button>
        <button
          onClick={handleUndo}
          className="w-10 h-10 rounded-full bg-white border border-gray-200 flex items-center justify-center text-sm shadow hover:bg-gray-50 transition-colors"
          aria-label="Undo"
          title="Undo last swipe (5 sec window)"
        >
          ↩
        </button>
        <button
          onClick={() => handleSwipe("LIKE")}
          disabled={swiping}
          className="w-14 h-14 rounded-full bg-white border-2 border-gray-200 flex items-center justify-center text-2xl shadow-md hover:border-rose-400 hover:text-rose-500 transition-colors disabled:opacity-50"
          aria-label="Like"
        >
          ♥
        </button>
      </div>

      <MatchModal
        open={!!matchData}
        matchId={matchData?.matchId ?? ""}
        myPhoto={matchData?.myPhoto ?? null}
        theirPhoto={matchData?.theirPhoto ?? null}
        theirName={matchData?.theirName ?? ""}
        onDismiss={() => setMatchData(null)}
      />

      <ReportModal
        open={!!reportTarget}
        reportedId={reportTarget?.userId ?? ""}
        reportedName={reportTarget?.name ?? ""}
        onClose={() => setReportTarget(null)}
        onBlocked={() => {
          setCandidates((prev) =>
            prev.filter((c) => c.userId !== reportTarget?.userId)
          );
        }}
      />

      <UpgradeModal
        open={upgradeOpen}
        onClose={() => setUpgradeOpen(false)}
        headline="You're out of swipes for today"
      />
    </div>
  );
}
