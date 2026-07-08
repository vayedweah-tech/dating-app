"use client";

import { AnimatePresence, motion } from "framer-motion";
import { useState } from "react";

const REASONS = [
  "Fake profile",
  "Inappropriate content",
  "Harassment",
  "Spam",
  "Other",
] as const;

type Props = {
  open: boolean;
  reportedId: string;
  reportedName: string;
  onClose: () => void;
  onBlocked?: () => void;
};

type Stage = "form" | "submitted";

export function ReportModal({
  open,
  reportedId,
  reportedName,
  onClose,
  onBlocked,
}: Props) {
  const [reason, setReason] = useState<string>(REASONS[0]);
  const [detail, setDetail] = useState("");
  const [stage, setStage] = useState<Stage>("form");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  function reset() {
    setStage("form");
    setReason(REASONS[0]);
    setDetail("");
    setError("");
    onClose();
  }

  async function submit() {
    setLoading(true);
    setError("");
    const res = await fetch("/api/reports", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reportedId, reason, detail: detail || undefined }),
    });
    const data = await res.json();
    setLoading(false);

    if (!res.ok) {
      setError(data.error ?? "Failed to submit report");
      return;
    }
    setStage("submitted");
  }

  async function blockUser() {
    setLoading(true);
    await fetch("/api/blocks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ blockedId: reportedId }),
    });
    setLoading(false);
    onBlocked?.();
    reset();
  }

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
          onClick={reset}
        >
          <motion.div
            initial={{ scale: 0.92, y: 12 }}
            animate={{ scale: 1, y: 0 }}
            className="bg-white rounded-3xl p-6 max-w-sm w-full"
            onClick={(e) => e.stopPropagation()}
          >
            {stage === "form" ? (
              <>
                <h3 className="font-bold text-gray-800 mb-1">
                  Report {reportedName}
                </h3>
                <p className="text-xs text-gray-500 mb-4">
                  Your report is anonymous and reviewed by our team.
                </p>

                {error && (
                  <p className="text-sm text-red-600 bg-red-50 rounded-lg px-3 py-2 mb-3">
                    {error}
                  </p>
                )}

                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Reason
                </label>
                <select
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  className="w-full rounded-xl border border-gray-200 px-4 py-3 mb-3 focus:outline-none focus:ring-2 focus:ring-rose-400"
                >
                  {REASONS.map((r) => (
                    <option key={r} value={r}>{r}</option>
                  ))}
                </select>

                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Details (optional)
                </label>
                <textarea
                  value={detail}
                  onChange={(e) => setDetail(e.target.value.slice(0, 200))}
                  rows={3}
                  className="w-full rounded-xl border border-gray-200 px-4 py-3 resize-none focus:outline-none focus:ring-2 focus:ring-rose-400"
                  placeholder="Anything else we should know…"
                />
                <p className="text-xs text-gray-400 text-right mb-4">
                  {detail.length}/200
                </p>

                <div className="flex gap-3">
                  <button
                    onClick={reset}
                    className="flex-1 border border-gray-200 text-gray-600 font-medium rounded-xl py-3"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={submit}
                    disabled={loading}
                    className="flex-1 bg-rose-500 hover:bg-rose-600 disabled:opacity-50 text-white font-semibold rounded-xl py-3"
                  >
                    {loading ? "Submitting…" : "Submit"}
                  </button>
                </div>
              </>
            ) : (
              <div className="text-center">
                <div className="text-4xl mb-3">✅</div>
                <h3 className="font-bold text-gray-800">
                  Thanks, we&apos;ve received your report
                </h3>
                <p className="text-sm text-gray-500 mt-2 mb-5">
                  Would you also like to block {reportedName}? They won&apos;t
                  appear in your discovery or matches again.
                </p>
                <div className="flex gap-3">
                  <button
                    onClick={reset}
                    className="flex-1 border border-gray-200 text-gray-600 font-medium rounded-xl py-3"
                  >
                    No, done
                  </button>
                  <button
                    onClick={blockUser}
                    disabled={loading}
                    className="flex-1 bg-gray-800 hover:bg-gray-900 disabled:opacity-50 text-white font-semibold rounded-xl py-3"
                  >
                    {loading ? "Blocking…" : "Block user"}
                  </button>
                </div>
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
