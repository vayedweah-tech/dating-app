"use client";

import { useRef, useState } from "react";

type Props = {
  onComplete: () => void;
  onBack: () => void;
};

export function StepVideo({ onComplete, onBack }: Props) {
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const mediaRecorder = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const videoPreview = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  async function startRecording() {
    setError("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user" },
        audio: true,
      });
      streamRef.current = stream;
      if (videoPreview.current) {
        videoPreview.current.srcObject = stream;
        videoPreview.current.play();
      }

      const recorder = new MediaRecorder(stream, { mimeType: "video/webm" });
      mediaRecorder.current = recorder;
      chunks.current = [];

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.current.push(e.data);
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunks.current, { type: "video/webm" });
        await uploadVideo(blob);
      };

      recorder.start();
      setRecording(true);

      setTimeout(() => {
        if (recorder.state === "recording") {
          recorder.stop();
          setRecording(false);
        }
      }, 8000);
    } catch {
      setError("Camera access denied. Try uploading a file instead.");
    }
  }

  function stopRecording() {
    mediaRecorder.current?.stop();
    setRecording(false);
    streamRef.current?.getTracks().forEach((t) => t.stop());
  }

  async function uploadVideo(blob: Blob) {
    setUploading(true);
    setError("");

    const formData = new FormData();
    formData.append("file", blob, "verification.webm");
    formData.append("type", "video");

    const res = await fetch("/api/upload", { method: "POST", body: formData });
    const data = await res.json();

    if (!res.ok) {
      setError(data.error ?? "Upload failed");
      setUploading(false);
      return;
    }

    setVideoUrl(data.url);
    setUploading(false);
  }

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("video/")) {
      setError("Please select a video file");
      return;
    }
    if (file.size > 20 * 1024 * 1024) {
      setError("Video must be under 20 MB");
      return;
    }
    await uploadVideo(file);
  }

  async function handleSubmit() {
    if (!videoUrl) {
      setError("Record or upload a verification video");
      return;
    }

    setLoading(true);
    setError("");

    const res = await fetch("/api/onboarding/video", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ videoUrl }),
    });
    const data = await res.json();

    if (!res.ok) {
      setError(data.error ?? "Failed to submit");
      setLoading(false);
      return;
    }

    onComplete();
  }

  return (
    <div className="space-y-4">
      <h2 className="text-xl font-semibold text-gray-800">Video verification</h2>
      <div className="bg-rose-50 rounded-xl p-4 text-sm text-rose-800">
        <p className="font-medium">Why we ask for this</p>
        <p className="mt-1 text-rose-700">
          A short video helps build trust and earns you a Verified badge.
          Our team reviews submissions within 24 hours.
        </p>
      </div>

      {error && (
        <p className="text-sm text-red-600 bg-red-50 rounded-lg px-3 py-2">{error}</p>
      )}

      <div className="aspect-video bg-gray-900 rounded-xl overflow-hidden relative">
        {videoUrl ? (
          <video src={videoUrl} controls className="w-full h-full object-cover" />
        ) : (
          <video
            ref={videoPreview}
            muted
            playsInline
            className="w-full h-full object-cover"
          />
        )}
        {recording && (
          <span className="absolute top-3 left-3 bg-red-500 text-white text-xs px-2 py-1 rounded-full animate-pulse">
            Recording…
          </span>
        )}
      </div>

      {!videoUrl && (
        <div className="flex gap-3">
          {!recording ? (
            <button
              type="button"
              onClick={startRecording}
              disabled={uploading}
              className="flex-1 bg-rose-500 text-white font-medium rounded-xl py-3"
            >
              Record 8 sec
            </button>
          ) : (
            <button
              type="button"
              onClick={stopRecording}
              className="flex-1 bg-gray-800 text-white font-medium rounded-xl py-3"
            >
              Stop
            </button>
          )}
          <label className="flex-1 border border-gray-200 text-gray-600 font-medium rounded-xl py-3 text-center cursor-pointer">
            {uploading ? "Uploading…" : "Upload file"}
            <input
              type="file"
              accept="video/*"
              className="hidden"
              onChange={handleFileUpload}
            />
          </label>
        </div>
      )}

      {videoUrl && (
        <button
          type="button"
          onClick={() => setVideoUrl(null)}
          className="text-sm text-gray-500 hover:text-gray-700"
        >
          Re-record / re-upload
        </button>
      )}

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
          disabled={loading || !videoUrl}
          className="flex-1 bg-rose-500 hover:bg-rose-600 disabled:opacity-50 text-white font-semibold rounded-xl py-3"
        >
          {loading ? "Submitting…" : "Submit for review"}
        </button>
      </div>
    </div>
  );
}
