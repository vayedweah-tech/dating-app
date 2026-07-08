"use client";

import { useEffect, useRef, useState } from "react";

const MAX_VOICE_SEC = 60;
const MAX_VIDEO_SEC = 15;

type RecorderProps = {
  onUploaded: (url: string, type: "VOICE" | "VIDEO") => void;
  onCancel: () => void;
  mode: "voice" | "video";
};

export function MediaRecorderPanel({ onUploaded, onCancel, mode }: RecorderProps) {
  const [recording, setRecording] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState("");
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const videoPreviewRef = useRef<HTMLVideoElement>(null);
  const cancelledRef = useRef(false);

  const maxSec = mode === "voice" ? MAX_VOICE_SEC : MAX_VIDEO_SEC;

  useEffect(() => {
    start();
    return () => cleanup();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function cleanup() {
    if (timerRef.current) clearInterval(timerRef.current);
    streamRef.current?.getTracks().forEach((t) => t.stop());
  }

  async function start() {
    setError("");
    cancelledRef.current = false;
    try {
      const stream = await navigator.mediaDevices.getUserMedia(
        mode === "voice"
          ? { audio: true }
          : { audio: true, video: { facingMode: "user" } }
      );
      streamRef.current = stream;

      if (mode === "video" && videoPreviewRef.current) {
        videoPreviewRef.current.srcObject = stream;
        videoPreviewRef.current.play();
      }

      const mimeType = mode === "voice" ? "audio/webm" : "video/webm";
      const recorder = new MediaRecorder(stream, { mimeType });
      recorderRef.current = recorder;
      chunksRef.current = [];

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };

      recorder.onstop = async () => {
        cleanup();
        if (cancelledRef.current) return;
        const blob = new Blob(chunksRef.current, { type: mimeType });
        await upload(blob);
      };

      recorder.start();
      setRecording(true);
      setSeconds(0);

      timerRef.current = setInterval(() => {
        setSeconds((s) => {
          if (s + 1 >= maxSec) {
            stop();
            return s + 1;
          }
          return s + 1;
        });
      }, 1000);
    } catch {
      setError(
        mode === "voice"
          ? "Microphone access denied."
          : "Camera access denied."
      );
    }
  }

  function stop() {
    if (timerRef.current) clearInterval(timerRef.current);
    if (recorderRef.current?.state === "recording") {
      recorderRef.current.stop();
    }
    setRecording(false);
  }

  function cancel() {
    cancelledRef.current = true;
    stop();
    cleanup();
    onCancel();
  }

  async function upload(blob: Blob) {
    setUploading(true);
    const formData = new FormData();
    formData.append(
      "file",
      blob,
      mode === "voice" ? "voice-note.webm" : "video-clip.webm"
    );
    formData.append("type", mode === "voice" ? "audio" : "video");

    const res = await fetch("/api/upload", { method: "POST", body: formData });
    const data = await res.json();

    setUploading(false);

    if (!res.ok) {
      setError(data.error ?? "Upload failed");
      return;
    }

    onUploaded(data.url, mode === "voice" ? "VOICE" : "VIDEO");
  }

  return (
    <div className="border-t border-gray-100 bg-white p-4">
      {error ? (
        <div className="flex items-center justify-between">
          <p className="text-sm text-red-600">{error}</p>
          <button onClick={cancel} className="text-sm text-gray-500">
            Close
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {mode === "video" && (
            <video
              ref={videoPreviewRef}
              muted
              playsInline
              className="w-full max-h-48 rounded-xl bg-black object-cover"
            />
          )}

          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span
                className={`w-3 h-3 rounded-full ${
                  recording ? "bg-red-500 animate-pulse" : "bg-gray-300"
                }`}
              />
              <span className="text-sm font-mono text-gray-700">
                0:{String(seconds).padStart(2, "0")} / 0:{maxSec}
              </span>
              {uploading && (
                <span className="text-sm text-gray-400">Uploading…</span>
              )}
            </div>

            <div className="flex gap-2">
              <button
                onClick={cancel}
                disabled={uploading}
                className="px-4 py-2 text-sm text-gray-500 hover:text-gray-700"
              >
                Cancel
              </button>
              <button
                onClick={stop}
                disabled={!recording || uploading}
                className="px-4 py-2 text-sm bg-rose-500 text-white rounded-xl disabled:opacity-50"
              >
                {mode === "voice" ? "Send voice note" : "Send clip"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
