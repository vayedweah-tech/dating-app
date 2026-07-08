"use client";

import { useEffect, useState } from "react";

type Props = {
  initialBoostedUntil: string | null;
};

function formatRemaining(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

/** Premium-only daily 30-minute discovery boost with a live countdown. */
export function BoostCard({ initialBoostedUntil }: Props) {
  const [boostedUntil, setBoostedUntil] = useState<Date | null>(
    initialBoostedUntil ? new Date(initialBoostedUntil) : null
  );
  const [now, setNow] = useState(() => Date.now());
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const active = boostedUntil !== null && boostedUntil.getTime() > now;

  useEffect(() => {
    if (!active) return;
    const interval = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(interval);
  }, [active]);

  async function activate() {
    setLoading(true);
    setError("");
    const res = await fetch("/api/profile/boost", { method: "POST" });
    const data = await res.json();
    setLoading(false);

    if (!res.ok) {
      setError(data.error ?? "Could not activate boost");
      return;
    }
    setBoostedUntil(new Date(data.boostedUntil));
  }

  return (
    <section className="rounded-2xl border border-amber-200 bg-gradient-to-br from-amber-50 to-rose-50 p-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="font-semibold text-gray-800">🚀 Profile boost</h2>
          <p className="text-xs text-gray-500 mt-0.5">
            Appear first in discovery for 30 minutes. One boost per day.
          </p>
        </div>
        {active ? (
          <div className="text-right flex-shrink-0 ml-3">
            <p className="text-lg font-bold text-amber-600 tabular-nums">
              {formatRemaining(boostedUntil!.getTime() - now)}
            </p>
            <p className="text-[10px] text-amber-600 uppercase tracking-wide">
              Boost active
            </p>
          </div>
        ) : (
          <button
            onClick={activate}
            disabled={loading}
            className="flex-shrink-0 ml-3 bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-white font-semibold rounded-xl px-4 py-2 text-sm"
          >
            {loading ? "Boosting…" : "Boost now"}
          </button>
        )}
      </div>
      {error && (
        <p className="text-sm text-red-600 bg-red-50 rounded-lg px-3 py-2 mt-3">
          {error}
        </p>
      )}
    </section>
  );
}
