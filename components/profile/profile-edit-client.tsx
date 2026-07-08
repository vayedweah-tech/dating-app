"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { PREFERENCE_OPTIONS } from "@/lib/matching";

const MAX_PHOTOS = 6;
const MIN_PHOTOS = 2;
const MAX_SIZE = 5 * 1024 * 1024;
const ALLOWED = ["image/jpeg", "image/png", "image/webp"];
const BIO_LIMIT = 150;

type ProfileData = {
  name: string | null;
  bio: string;
  photos: string[];
  searchRadiusKm: number;
  genderPreferences: string[];
  verifiedStatus: string;
};

export function ProfileEditClient() {
  const router = useRouter();
  const [data, setData] = useState<ProfileData | null>(null);
  const [initialPhotos, setInitialPhotos] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    fetch("/api/profile")
      .then((res) => res.json())
      .then((d) => {
        setData(d);
        setInitialPhotos(d.photos ?? []);
      })
      .catch(() => setError("Failed to load profile"));
  }, []);

  const uploadFile = useCallback(
    async (file: File) => {
      if (!data) return;
      if (!ALLOWED.includes(file.type)) {
        setError("Only JPEG, PNG, and WebP images allowed");
        return;
      }
      if (file.size > MAX_SIZE) {
        setError("Image must be under 5 MB");
        return;
      }
      if (data.photos.length >= MAX_PHOTOS) {
        setError(`Maximum ${MAX_PHOTOS} photos`);
        return;
      }

      setUploading(true);
      setError("");

      const formData = new FormData();
      formData.append("file", file);
      formData.append("type", "image");

      const res = await fetch("/api/upload", { method: "POST", body: formData });
      const json = await res.json();
      setUploading(false);

      if (!res.ok) {
        setError(json.error ?? "Upload failed");
        return;
      }
      setData((prev) =>
        prev ? { ...prev, photos: [...prev.photos, json.url] } : prev
      );
    },
    [data]
  );

  if (!data) {
    return <p className="text-gray-400 animate-pulse py-12 text-center">Loading…</p>;
  }

  const photosChanged =
    JSON.stringify(data.photos) !== JSON.stringify(initialPhotos);

  function update(patch: Partial<ProfileData>) {
    setData((prev) => (prev ? { ...prev, ...patch } : prev));
    setSaved(false);
  }

  function reorderPhoto(from: number, to: number) {
    if (from === to || !data) return;
    const next = [...data.photos];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item);
    update({ photos: next });
  }

  function togglePreference(value: string) {
    if (!data) return;
    const has = data.genderPreferences.includes(value);
    const next =
      value === "EVERYONE"
        ? ["EVERYONE"]
        : [
            ...data.genderPreferences.filter((p) => p !== "EVERYONE" && p !== value),
            ...(has ? [] : [value]),
          ];
    if (next.length === 0) return;
    update({ genderPreferences: next });
  }

  async function save() {
    if (!data) return;
    if (data.photos.length < MIN_PHOTOS) {
      setError(`Keep at least ${MIN_PHOTOS} photos`);
      return;
    }
    setSaving(true);
    setError("");

    const res = await fetch("/api/profile", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        bio: data.bio,
        photos: data.photos,
        searchRadiusKm: data.searchRadiusKm,
        genderPreferences: data.genderPreferences,
      }),
    });
    const json = await res.json();
    setSaving(false);

    if (!res.ok) {
      setError(json.error ?? "Failed to save");
      return;
    }

    setSaved(true);
    setInitialPhotos(data.photos);
    if (json.reVerificationRequired) {
      router.push("/pending");
      router.refresh();
    }
  }

  return (
    <div className="space-y-6">
      {error && (
        <p className="text-sm text-red-600 bg-red-50 rounded-lg px-3 py-2">{error}</p>
      )}
      {saved && (
        <p className="text-sm text-green-700 bg-green-50 rounded-lg px-3 py-2">
          Profile saved.
        </p>
      )}

      {/* Photos */}
      <section>
        <h2 className="font-semibold text-gray-800 mb-1">Photos</h2>
        <p className="text-xs text-gray-500 mb-3">
          Drag to reorder — first photo is your primary.
          {photosChanged && (
            <span className="text-amber-600 font-medium">
              {" "}Changing photos sends your profile back for review.
            </span>
          )}
        </p>
        <div className="grid grid-cols-3 gap-2">
          {data.photos.map((url, idx) => (
            <div
              key={url}
              draggable
              onDragStart={() => setDragIdx(idx)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => {
                if (dragIdx !== null) reorderPhoto(dragIdx, idx);
                setDragIdx(null);
              }}
              className={`relative aspect-[3/4] rounded-xl overflow-hidden border-2 ${
                idx === 0 ? "border-rose-500" : "border-gray-200"
              } cursor-grab active:cursor-grabbing`}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={url} alt="" className="w-full h-full object-cover" />
              {idx === 0 && (
                <span className="absolute top-1 left-1 bg-rose-500 text-white text-[10px] px-1.5 py-0.5 rounded-full">
                  Primary
                </span>
              )}
              <button
                type="button"
                onClick={() =>
                  update({ photos: data.photos.filter((_, i) => i !== idx) })
                }
                className="absolute top-1 right-1 bg-black/50 text-white w-6 h-6 rounded-full text-xs"
                aria-label="Remove photo"
              >
                ×
              </button>
            </div>
          ))}

          {data.photos.length < MAX_PHOTOS && (
            <label className="aspect-[3/4] rounded-xl border-2 border-dashed border-gray-300 flex flex-col items-center justify-center cursor-pointer hover:border-rose-400 transition-colors">
              <span className="text-2xl text-gray-400">+</span>
              <span className="text-xs text-gray-400 mt-1">
                {uploading ? "Uploading…" : "Add photo"}
              </span>
              <input
                type="file"
                accept={ALLOWED.join(",")}
                className="hidden"
                disabled={uploading}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) uploadFile(file);
                  e.target.value = "";
                }}
              />
            </label>
          )}
        </div>
      </section>

      {/* Bio */}
      <section>
        <h2 className="font-semibold text-gray-800 mb-2">Bio</h2>
        <textarea
          value={data.bio}
          onChange={(e) => update({ bio: e.target.value.slice(0, BIO_LIMIT) })}
          rows={3}
          className="w-full rounded-xl border border-gray-200 px-4 py-3 resize-none focus:outline-none focus:ring-2 focus:ring-rose-400"
          placeholder="Tell people about yourself…"
        />
        <p className="text-xs text-gray-400 text-right">
          {data.bio.length}/{BIO_LIMIT}
        </p>
      </section>

      {/* Search radius */}
      <section>
        <h2 className="font-semibold text-gray-800 mb-2">
          Search radius: {data.searchRadiusKm} km
        </h2>
        <input
          type="range"
          min={5}
          max={500}
          step={5}
          value={data.searchRadiusKm}
          onChange={(e) => update({ searchRadiusKm: Number(e.target.value) })}
          className="w-full accent-rose-500"
        />
      </section>

      {/* Gender preference */}
      <section>
        <h2 className="font-semibold text-gray-800 mb-2">Show me</h2>
        <div className="flex flex-wrap gap-2">
          {PREFERENCE_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => togglePreference(opt.value)}
              className={`px-4 py-2 rounded-full text-sm font-medium border transition-colors ${
                data.genderPreferences.includes(opt.value)
                  ? "bg-rose-500 text-white border-rose-500"
                  : "bg-white text-gray-600 border-gray-200 hover:border-rose-300"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </section>

      <button
        onClick={save}
        disabled={saving || uploading}
        className="w-full bg-rose-500 hover:bg-rose-600 disabled:opacity-50 text-white font-semibold rounded-xl py-3.5"
      >
        {saving ? "Saving…" : "Save changes"}
      </button>
    </div>
  );
}
