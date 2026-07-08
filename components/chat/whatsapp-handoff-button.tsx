"use client";

import { AnimatePresence, motion } from "framer-motion";
import { useCallback, useEffect, useState } from "react";

type ConsentState = {
  myConsent: boolean;
  theirConsent: boolean;
  activated: boolean;
  whatsappNumber: string | null;
  otherName: string;
};

type Props = {
  matchId: string;
  otherName: string;
  /** Incremented by the parent whenever a handoff socket event arrives. */
  refreshSignal: number;
};

export function WhatsappHandoffButton({ matchId, otherName, refreshSignal }: Props) {
  const [state, setState] = useState<ConsentState | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch(`/api/matches/${matchId}/whatsapp-consent`);
    if (res.ok) setState(await res.json());
  }, [matchId]);

  useEffect(() => {
    load();
  }, [load, refreshSignal]);

  async function consent() {
    setLoading(true);
    const res = await fetch(`/api/matches/${matchId}/whatsapp-consent`, {
      method: "POST",
    });
    if (res.ok) setState(await res.json());
    setLoading(false);
    setConfirmOpen(false);
  }

  if (!state) return null;

  const waLink = state.whatsappNumber
    ? `https://wa.me/${state.whatsappNumber}?text=${encodeURIComponent("Hey! We matched on Kindred")}`
    : null;

  return (
    <>
      {state.activated && waLink ? (
        <a
          href={waLink}
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center gap-1.5 px-3 py-1.5 text-xs bg-green-500 text-white rounded-full font-medium hover:bg-green-600"
          title="Open WhatsApp chat"
        >
          💬 Open WhatsApp
        </a>
      ) : state.myConsent ? (
        <span
          className="px-3 py-1.5 text-xs bg-gray-100 text-gray-500 rounded-full font-medium"
          title={`Waiting for ${otherName} to opt in`}
        >
          ⏳ Waiting for match…
        </span>
      ) : (
        <button
          onClick={() => setConfirmOpen(true)}
          className="px-3 py-1.5 text-xs bg-green-50 text-green-700 rounded-full font-medium hover:bg-green-100"
          title="Connect on WhatsApp"
        >
          💬 Connect on WhatsApp
        </button>
      )}

      <AnimatePresence>
        {confirmOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
            onClick={() => setConfirmOpen(false)}
          >
            <motion.div
              initial={{ scale: 0.92, y: 12 }}
              animate={{ scale: 1, y: 0 }}
              className="bg-white rounded-3xl p-6 max-w-sm w-full text-center"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="text-4xl mb-3">💬</div>
              <h3 className="font-bold text-gray-800 mb-2">
                Connect on WhatsApp?
              </h3>
              <p className="text-sm text-gray-500 mb-5">
                This will share your WhatsApp number with {otherName} once they
                also agree. Both of you must opt in before any numbers are
                exchanged.
              </p>
              <div className="flex gap-3">
                <button
                  onClick={() => setConfirmOpen(false)}
                  className="flex-1 border border-gray-200 text-gray-600 font-medium rounded-xl py-3"
                >
                  Cancel
                </button>
                <button
                  onClick={consent}
                  disabled={loading}
                  className="flex-1 bg-green-500 hover:bg-green-600 disabled:opacity-50 text-white font-semibold rounded-xl py-3"
                >
                  {loading ? "Confirming…" : "Confirm"}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
