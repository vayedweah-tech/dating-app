"use client";

import { useState } from "react";
import { Gender, GenderPreference } from "@prisma/client";
import { GENDER_OPTIONS, PREFERENCE_OPTIONS } from "@/lib/matching";

type Props = {
  initial: {
    name?: string;
    gender?: Gender;
    genderPreferences?: GenderPreference[];
    city?: string;
    bio?: string;
  };
  onComplete: () => void;
};

export function StepBasicInfo({ initial, onComplete }: Props) {
  const [name, setName] = useState(initial.name ?? "");
  const [gender, setGender] = useState<Gender>(initial.gender ?? "MALE");
  const [prefs, setPrefs] = useState<GenderPreference[]>(
    initial.genderPreferences?.length ? initial.genderPreferences : ["EVERYONE"]
  );
  const [city, setCity] = useState(initial.city ?? "");
  const [bio, setBio] = useState(initial.bio ?? "");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  function togglePref(value: GenderPreference) {
    if (value === "EVERYONE") {
      setPrefs(["EVERYONE"]);
      return;
    }
    setPrefs((prev) => {
      const without = prev.filter((p) => p !== "EVERYONE" && p !== value);
      if (prev.includes(value)) return without.length ? without : ["EVERYONE"];
      return [...without, value];
    });
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError("");

    const res = await fetch("/api/onboarding/basic", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, gender, genderPreferences: prefs, city, bio }),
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
    <form onSubmit={handleSubmit} className="space-y-4">
      <h2 className="text-xl font-semibold text-gray-800">Tell us about you</h2>

      {error && (
        <p className="text-sm text-red-600 bg-red-50 rounded-lg px-3 py-2">{error}</p>
      )}

      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">Name</label>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="w-full rounded-xl border border-gray-200 px-4 py-3 focus:outline-none focus:ring-2 focus:ring-rose-400"
          required
          minLength={2}
          maxLength={50}
        />
      </div>

      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">I am</label>
        <select
          value={gender}
          onChange={(e) => setGender(e.target.value as Gender)}
          className="w-full rounded-xl border border-gray-200 px-4 py-3 focus:outline-none focus:ring-2 focus:ring-rose-400"
        >
          {GENDER_OPTIONS.map((g) => (
            <option key={g.value} value={g.value}>{g.label}</option>
          ))}
        </select>
      </div>

      <div>
        <label className="block text-sm font-medium text-gray-700 mb-2">
          Interested in
        </label>
        <div className="flex flex-wrap gap-2">
          {PREFERENCE_OPTIONS.map((p) => (
            <button
              key={p.value}
              type="button"
              onClick={() => togglePref(p.value)}
              className={`px-3 py-1.5 rounded-full text-sm border transition-colors ${
                prefs.includes(p.value)
                  ? "bg-rose-500 text-white border-rose-500"
                  : "bg-white text-gray-600 border-gray-200 hover:border-rose-300"
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">City</label>
        <input
          value={city}
          onChange={(e) => setCity(e.target.value)}
          placeholder="e.g. Austin, TX"
          className="w-full rounded-xl border border-gray-200 px-4 py-3 focus:outline-none focus:ring-2 focus:ring-rose-400"
          required
        />
      </div>

      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">Bio</label>
        <textarea
          value={bio}
          onChange={(e) => setBio(e.target.value.slice(0, 150))}
          rows={3}
          className="w-full rounded-xl border border-gray-200 px-4 py-3 focus:outline-none focus:ring-2 focus:ring-rose-400 resize-none"
          placeholder="A few words about yourself…"
        />
        <p className="text-xs text-gray-400 mt-1 text-right">{bio.length}/150</p>
      </div>

      <button
        type="submit"
        disabled={loading || !name || !city}
        className="w-full bg-rose-500 hover:bg-rose-600 disabled:opacity-50 text-white font-semibold rounded-xl py-3"
      >
        {loading ? "Saving…" : "Continue"}
      </button>
    </form>
  );
}
