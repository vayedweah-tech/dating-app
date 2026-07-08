"use client";

import { useCallback, useEffect, useState } from "react";

type Milestone = {
  count: number;
  bonusDays: number;
  label: string;
  reached: boolean;
  claimed: boolean;
};

type ReferralStatus = {
  code: string;
  link: string;
  successfulReferrals: number;
  bonusDaysRemaining: number;
  milestones: Milestone[];
  nextMilestone: { count: number; label: string } | null;
};

export function ReferralsClient() {
  const [status, setStatus] = useState<ReferralStatus | null>(null);
  const [copied, setCopied] = useState(false);
  const [claiming, setClaiming] = useState<number | null>(null);
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    const res = await fetch("/api/referrals");
    if (res.ok) setStatus(await res.json());
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function copyLink() {
    if (!status) return;
    try {
      await navigator.clipboard.writeText(status.link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* clipboard unavailable */
    }
  }

  async function claim(milestone: number) {
    setClaiming(milestone);
    setMessage("");
    try {
      const res = await fetch("/api/referrals/claim", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ milestone }),
      });
      const data = await res.json();
      if (res.ok) {
        setMessage(`🎉 Claimed ${data.bonusDays} days of free Premium!`);
        await load();
      } else {
        setMessage(data.error ?? "Claim failed");
      }
    } finally {
      setClaiming(null);
    }
  }

  if (!status) {
    return (
      <div className="py-16 text-center text-gray-400 text-sm">Loading…</div>
    );
  }

  const target = status.nextMilestone?.count ?? status.milestones[status.milestones.length - 1].count;
  const progress = Math.min(100, Math.round((status.successfulReferrals / target) * 100));

  return (
    <div className="space-y-6">
      {/* Code + link */}
      <section className="border border-rose-100 bg-rose-50/50 rounded-2xl p-5 text-center">
        <p className="text-sm text-gray-600">Your referral code</p>
        <p className="text-3xl font-mono font-bold tracking-widest text-rose-600 mt-1">
          {status.code}
        </p>
        <p className="text-xs text-gray-500 mt-3 break-all">{status.link}</p>
        <button
          onClick={copyLink}
          className="mt-3 bg-rose-500 hover:bg-rose-600 text-white text-sm font-semibold rounded-xl px-5 py-2.5"
        >
          {copied ? "Copied! ✓" : "Copy invite link"}
        </button>
      </section>

      {/* Progress */}
      <section className="border border-gray-100 rounded-2xl p-5">
        <div className="flex items-baseline justify-between">
          <h2 className="font-semibold text-gray-800">
            {status.successfulReferrals} successful referral
            {status.successfulReferrals === 1 ? "" : "s"}
          </h2>
          {status.nextMilestone && (
            <span className="text-xs text-gray-500">
              {status.nextMilestone.count - status.successfulReferrals} more →{" "}
              {status.nextMilestone.label}
            </span>
          )}
        </div>
        <div className="mt-3 h-3 bg-gray-100 rounded-full overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-rose-400 to-rose-600 rounded-full transition-all"
            style={{ width: `${progress}%` }}
          />
        </div>
        <p className="text-xs text-gray-400 mt-2">
          Friends count once they sign up with your link and finish onboarding.
        </p>
        {status.bonusDaysRemaining > 0 && (
          <p className="text-sm text-amber-700 bg-amber-50 rounded-lg px-3 py-2 mt-3">
            ⭐ {status.bonusDaysRemaining} bonus Premium day
            {status.bonusDaysRemaining === 1 ? "" : "s"} remaining
          </p>
        )}
      </section>

      {/* Milestones */}
      <section className="space-y-3">
        {status.milestones.map((m) => (
          <div
            key={m.count}
            className={`flex items-center justify-between border rounded-2xl p-4 ${
              m.reached ? "border-rose-200 bg-rose-50/40" : "border-gray-100"
            }`}
          >
            <div>
              <p className="font-semibold text-gray-800">
                {m.count} referrals
              </p>
              <p className="text-sm text-gray-500">{m.label}</p>
            </div>
            {m.claimed ? (
              <span className="text-sm text-green-600 font-medium">Claimed ✓</span>
            ) : m.reached ? (
              <button
                onClick={() => claim(m.count)}
                disabled={claiming === m.count}
                className="bg-rose-500 hover:bg-rose-600 disabled:opacity-50 text-white text-sm font-semibold rounded-xl px-4 py-2"
              >
                {claiming === m.count ? "Claiming…" : "Claim"}
              </button>
            ) : (
              <span className="text-sm text-gray-300">🔒</span>
            )}
          </div>
        ))}
      </section>

      {message && (
        <p className="text-sm text-center text-gray-700 bg-gray-50 rounded-xl px-4 py-3">
          {message}
        </p>
      )}
    </div>
  );
}
