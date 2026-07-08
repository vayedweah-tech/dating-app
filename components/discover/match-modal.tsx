"use client";

import { motion, AnimatePresence } from "framer-motion";
import confetti from "canvas-confetti";
import { useRouter } from "next/navigation";
import { useEffect } from "react";

type Props = {
  open: boolean;
  matchId: string;
  myPhoto: string | null;
  theirPhoto: string | null;
  theirName: string;
  onDismiss: () => void;
};

export function MatchModal({
  open,
  matchId,
  myPhoto,
  theirPhoto,
  theirName,
  onDismiss,
}: Props) {
  const router = useRouter();

  useEffect(() => {
    if (open) {
      confetti({
        particleCount: 120,
        spread: 80,
        origin: { y: 0.6 },
        colors: ["#f43f5e", "#fb7185", "#fda4af", "#fecdd3"],
      });
    }
  }, [open]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
        >
          <motion.div
            initial={{ scale: 0.8, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.8, opacity: 0 }}
            transition={{ type: "spring", stiffness: 300, damping: 25 }}
            className="bg-gradient-to-b from-rose-500 to-rose-600 rounded-3xl p-8 max-w-sm w-full text-center shadow-2xl"
          >
            <motion.h2
              initial={{ y: 20, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              transition={{ delay: 0.2 }}
              className="text-3xl font-bold text-white mb-6"
            >
              It&apos;s a Match!
            </motion.h2>

            <div className="flex justify-center items-center gap-[-20px] mb-6">
              <motion.div
                initial={{ x: -60, opacity: 0 }}
                animate={{ x: 0, opacity: 1 }}
                transition={{ delay: 0.3, type: "spring" }}
                className="w-24 h-24 rounded-full overflow-hidden border-4 border-white shadow-lg -mr-4"
              >
                {myPhoto ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={myPhoto} alt="You" className="w-full h-full object-cover" />
                ) : (
                  <div className="w-full h-full bg-rose-300" />
                )}
              </motion.div>
              <motion.div
                initial={{ x: 60, opacity: 0 }}
                animate={{ x: 0, opacity: 1 }}
                transition={{ delay: 0.3, type: "spring" }}
                className="w-24 h-24 rounded-full overflow-hidden border-4 border-white shadow-lg"
              >
                {theirPhoto ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={theirPhoto} alt={theirName} className="w-full h-full object-cover" />
                ) : (
                  <div className="w-full h-full bg-rose-300" />
                )}
              </motion.div>
            </div>

            <p className="text-white/90 mb-6">
              You and <span className="font-semibold">{theirName}</span> liked each other!
            </p>

            <div className="space-y-3">
              <button
                onClick={() => router.push(`/chat/${matchId}`)}
                className="w-full bg-white text-rose-600 font-semibold rounded-xl py-3 hover:bg-rose-50 transition-colors"
              >
                Send a message
              </button>
              <button
                onClick={onDismiss}
                className="w-full border-2 border-white/50 text-white font-medium rounded-xl py-3 hover:bg-white/10 transition-colors"
              >
                Keep swiping
              </button>
              <button
                onClick={() => router.push("/referrals")}
                className="w-full text-white/80 text-sm hover:text-white transition-colors"
              >
                🎁 Know someone else looking? Invite friends, earn Premium
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
