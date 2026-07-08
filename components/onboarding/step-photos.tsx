"use client";

import { useCallback, useState } from "react";

const MAX_PHOTOS = 6;
const MIN_PHOTOS = 2;
const MAX_SIZE = 5 * 1024 * 1024;
const ALLOWED = ["image/jpeg", "image/png", "image/webp"];

type Props = {
  initialPhotos?: string[];
  onComplete: () => void;
  onBack: () => void;
};

export function StepPhotos({ initialPhotos = [], onComplete, onBack }: Props) {
  const [photos, setPhotos] = useState<string[]>(initialPhotos);
  const [uploading, setUploading] = useState(false);
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const uploadFile = useCallback(async (file: File) => {
    if (!ALLOWED.includes(file.type)) {
      setError("Only JPEG, PNG, and WebP images allowed");
      return;
    }
    if (file.size > MAX_SIZE) {
      setError("Image must be under 5 MB");
      return;
    }
    if (photos.length >= MAX_PHOTOS) {
      setError(`Maximum ${MAX_PHOTOS} photos`);
      return;
    }

    setUploading(true);
    setError("");

    const formData = new FormData();
    formData.append("file", file);
    formData.append("type", "image");

    const res = await fetch("/api/upload", { method: "POST", body: formData });
    const data = await res.json();

    if (!res.ok) {
      setError(data.error ?? "Upload failed");
      setUploading(false);
      return;
    }

    setPhotos((prev) => [...prev, data.url]);
    setUploading(false);
  }, [photos.length]);

  function handleDropReorder(from: number, to: number) {
    if (from === to) return;
    setPhotos((prev) => {
      const next = [...prev];
      const [item] = next.splice(from, 1);
      next.splice(to, 0, item);
      return next;
    });
  }

  function removePhoto(idx: number) {
    setPhotos((prev) => prev.filter((_, i) => i !== idx));
  }

  async function handleSubmit() {
    if (photos.length < MIN_PHOTOS) {
      setError(`Add at least ${MIN_PHOTOS} photos`);
      return;
    }

    setLoading(true);
    setError("");

    const res = await fetch("/api/onboarding/photos", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ photos }),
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
      <h2 className="text-xl font-semibold text-gray-800">Add your photos</h2>
      <p className="text-sm text-gray-500">
        Upload 2–6 photos. Drag to reorder — first photo is your primary.
      </p>

      {error && (
        <p className="text-sm text-red-600 bg-red-50 rounded-lg px-3 py-2">{error}</p>
      )}

      <div className="grid grid-cols-3 gap-2">
        {photos.map((url, idx) => (
          <div
            key={url}
            draggable
            onDragStart={() => setDragIdx(idx)}
            onDragOver={(e) => e.preventDefault()}
            onDrop={() => {
              if (dragIdx !== null) handleDropReorder(dragIdx, idx);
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
              onClick={() => removePhoto(idx)}
              className="absolute top-1 right-1 bg-black/50 text-white w-6 h-6 rounded-full text-xs"
            >
              ×
            </button>
          </div>
        ))}

        {photos.length < MAX_PHOTOS && (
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

      <div className="flex gap-3">
        <button
          type="button"
          onClick={onBack}
          className="flex-1 border border-gray-200 text-gray-600 font-medium rounded-xl py-3"
        >
          Back
        </button>
        <button
          type="button"
          onClick={handleSubmit}
          disabled={loading || photos.length < MIN_PHOTOS}
          className="flex-1 bg-rose-500 hover:bg-rose-600 disabled:opacity-50 text-white font-semibold rounded-xl py-3"
        >
          {loading ? "Saving…" : "Continue"}
        </button>
      </div>
    </div>
  );
}
