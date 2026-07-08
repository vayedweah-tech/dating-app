"use client";

import { AnimatePresence, motion } from "framer-motion";
import { useState } from "react";
import { PREMIUM_BENEFITS } from "@/lib/premium";

type Props = {
  open: boolean;
  onClose: () => void;
  /** Contextual headline, e.g. "You're out of swipes for today" */
  headline?: string;
};

export function UpgradeModal({ open, onClose, headline }: Props) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function upgrade() {
    setLoading(true);
    setError("");
    const res = await fetch("/api/billing/create-checkout", { method: "POST" });
    const data = await res.json();
    if (!res.ok || !data.url) {
      setError(data.error ?? "Could not start checkout");
      setLoading(false);
      return;
    }
    window.location.href = data.url;
  }

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
          onClick={onClose}
        >
          <motion.div
            initial={{ scale: 0.92, y: 12 }}
            animate={{ scale: 1, y: 0 }}
            className="bg-white rounded-3xl p-6 max-w-sm w-full"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="text-center mb-5">
              <div className="text-4xl mb-2">⭐</div>
              <h3 className="text-xl font-bold text-gray-800">
                {headline ?? "Upgrade to Kindred Premium"}
              </h3>
            </div>

            <ul className="space-y-4 mb-6">
              {PREMIUM_BENEFITS.map((b) => (
                <li key={b.title} className="flex gap-3">
                  <span className="text-2xl flex-shrink-0">{b.icon}</span>
                  <div>
                    <p className="font-semibold text-gray-800 text-sm">{b.title}</p>
                    <p className="text-xs text-gray-500">{b.detail}</p>
                  </div>
                </li>
              ))}
            </ul>

            {error && (
              <p className="text-sm text-red-600 bg-red-50 rounded-lg px-3 py-2 mb-3">
                {error}
              </p>
            )}

            <button
              onClick={upgrade}
              disabled={loading}
              className="w-full bg-gradient-to-r from-rose-500 to-amber-500 hover:from-rose-600 hover:to-amber-600 disabled:opacity-50 text-white font-bold rounded-xl py-3.5"
            >
              {loading ? "Redirecting…" : "Upgrade — $9.99/mo"}
            </button>
            <button
              onClick={onClose}
              className="w-full text-gray-400 text-sm mt-3 hover:text-gray-600"
            >
              Not now
            </button>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
