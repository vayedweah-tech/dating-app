"use client";

import { useEffect, useMemo, useState } from "react";

type Interest = { id: string; name: string; category: string };

type SelectedInterest = Interest & { rank: number | null };

type Props = {
  initialInterests?: { id: string; name: string; category: string; rank: number | null }[];
  onComplete: () => void;
  onBack: () => void;
};

export function StepInterests({ initialInterests = [], onComplete, onBack }: Props) {
  const [grouped, setGrouped] = useState<Record<string, Interest[]>>({});
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<SelectedInterest[]>(
    initialInterests.map((i) => ({ ...i, rank: i.rank }))
  );
  const [rankMode, setRankMode] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch("/api/interests")
      .then((r) => r.json())
      .then((d) => setGrouped(d.grouped ?? {}));
  }, []);

  const filtered = useMemo(() => {
    const q = search.toLowerCase();
    const result: Record<string, Interest[]> = {};
    for (const [cat, items] of Object.entries(grouped)) {
      const filteredItems = items.filter((i) => i.name.toLowerCase().includes(q));
      if (filteredItems.length) result[cat] = filteredItems;
    }
    return result;
  }, [grouped, search]);

  function toggleInterest(interest: Interest) {
    setSelected((prev) => {
      const exists = prev.find((s) => s.id === interest.id);
      if (exists) return prev.filter((s) => s.id !== interest.id);
      return [...prev, { ...interest, rank: null }];
    });
  }

  function assignRank(interestId: string, rank: number) {
    setSelected((prev) =>
      prev.map((s) => {
        if (s.id === interestId) return { ...s, rank };
        if (s.rank === rank) return { ...s, rank: null };
        return s;
      })
    );
  }

  async function handleSubmit() {
    if (selected.length < 3) {
      setError("Select at least 3 interests");
      return;
    }

    if (rankMode) {
      const ranked = selected.filter((s) => s.rank != null);
      if (ranked.length < 3) {
        setError("Rank your top 3 interests");
        return;
      }
    } else {
      setRankMode(true);
      return;
    }

    setLoading(true);
    setError("");

    const res = await fetch("/api/onboarding/interests", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        interests: selected.map((s) => ({
          interestId: s.id,
          rank: s.rank,
        })),
      }),
    });
    const data = await res.json();

    if (!res.ok) {
      setError(data.error ?? "Failed to save");
      setLoading(false);
      return;
    }

    onComplete();
  }

  return (
    <div className="space-y-4">
      <h2 className="text-xl font-semibold text-gray-800">
        {rankMode ? "Rank your top 3" : "Pick your interests"}
      </h2>
      <p className="text-sm text-gray-500">
        {rankMode
          ? "Tap to assign ranks 1–3 to your favorites."
          : "Select at least 3 interests that describe you."}
      </p>

      {error && (
        <p className="text-sm text-red-600 bg-red-50 rounded-lg px-3 py-2">{error}</p>
      )}

      {!rankMode && (
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search interests…"
          className="w-full rounded-xl border border-gray-200 px-4 py-2.5 focus:outline-none focus:ring-2 focus:ring-rose-400"
        />
      )}

      {rankMode ? (
        <div className="space-y-2">
          {selected.map((s) => (
            <div
              key={s.id}
              className="flex items-center justify-between bg-white border border-gray-200 rounded-xl px-4 py-3"
            >
              <span className="font-medium text-gray-800">{s.name}</span>
              <div className="flex gap-1">
                {[1, 2, 3].map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => assignRank(s.id, r)}
                    className={`w-8 h-8 rounded-full text-sm font-bold ${
                      s.rank === r
                        ? "bg-rose-500 text-white"
                        : "bg-gray-100 text-gray-500 hover:bg-rose-100"
                    }`}
                  >
                    {r}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="max-h-64 overflow-y-auto space-y-4">
          {Object.entries(filtered).map(([category, items]) => (
            <div key={category}>
              <h3 className="text-xs font-semibold text-gray-400 uppercase mb-2">
                {category}
              </h3>
              <div className="flex flex-wrap gap-2">
                {items.map((interest) => {
                  const isSelected = selected.some((s) => s.id === interest.id);
                  return (
                    <button
                      key={interest.id}
                      type="button"
                      onClick={() => toggleInterest(interest)}
                      className={`px-3 py-1.5 rounded-full text-sm border transition-colors ${
                        isSelected
                          ? "bg-rose-500 text-white border-rose-500"
                          : "bg-white text-gray-600 border-gray-200 hover:border-rose-300"
                      }`}
                    >
                      {interest.name}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      {!rankMode && selected.length > 0 && (
        <p className="text-xs text-gray-500">{selected.length} selected</p>
      )}

      <div className="flex gap-3">
        <button
          type="button"
          onClick={rankMode ? () => setRankMode(false) : onBack}
          className="flex-1 border border-gray-200 text-gray-600 font-medium rounded-xl py-3"
        >
          Back
        </button>
        <button
          type="button"
          onClick={handleSubmit}
          disabled={loading || selected.length < 3}
          className="flex-1 bg-rose-500 hover:bg-rose-600 disabled:opacity-50 text-white font-semibold rounded-xl py-3"
        >
          {loading ? "Saving…" : rankMode ? "Continue" : "Rank top 3 →"}
        </button>
      </div>
    </div>
  );
}
