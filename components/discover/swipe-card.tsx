"use client";

import {
  motion,
  useMotionValue,
  useTransform,
  PanInfo,
} from "framer-motion";
import { useState } from "react";

export type SwipeCandidate = {
  userId: string;
  name: string;
  age: number;
  city: string | null;
  bio: string | null;
  photos: string[];
  sharedInterests: string[];
  matchScore: number;
  distanceKm: number | null;
};

type Props = {
  candidate: SwipeCandidate;
  onSwipe: (direction: "LIKE" | "PASS") => void;
  onReport?: () => void;
  isTop: boolean;
};

export function SwipeCard({ candidate, onSwipe, onReport, isTop }: Props) {
  const [photoIdx, setPhotoIdx] = useState(0);
  const x = useMotionValue(0);
  const rotate = useTransform(x, [-200, 200], [-18, 18]);
  const likeOpacity = useTransform(x, [0, 100], [0, 1]);
  const passOpacity = useTransform(x, [-100, 0], [1, 0]);

  function handleDragEnd(_: unknown, info: PanInfo) {
    if (info.offset.x > 100) {
      onSwipe("LIKE");
    } else if (info.offset.x < -100) {
      onSwipe("PASS");
    }
  }

  function tapPhoto(zone: "left" | "right") {
    if (candidate.photos.length <= 1) return;
    if (zone === "left") {
      setPhotoIdx((i) => Math.max(0, i - 1));
    } else {
      setPhotoIdx((i) => Math.min(candidate.photos.length - 1, i + 1));
    }
  }

  const photo = candidate.photos[photoIdx] ?? candidate.photos[0];

  return (
    <motion.div
      className="absolute inset-0"
      style={{ x, rotate, zIndex: isTop ? 10 : 0 }}
      drag={isTop ? "x" : false}
      dragConstraints={{ left: 0, right: 0 }}
      dragElastic={0.9}
      onDragEnd={isTop ? handleDragEnd : undefined}
      whileTap={isTop ? { cursor: "grabbing" } : undefined}
    >
      <div className="relative w-full h-full rounded-2xl overflow-hidden shadow-xl bg-gray-900 select-none">
        {photo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={photo}
            alt={candidate.name}
            className="w-full h-full object-cover pointer-events-none"
            draggable={false}
          />
        ) : (
          <div className="w-full h-full bg-gray-300 flex items-center justify-center text-gray-500">
            No photo
          </div>
        )}

        {candidate.photos.length > 1 && isTop && (
          <>
            <div
              className="absolute inset-y-0 left-0 w-1/3 z-10"
              onClick={() => tapPhoto("left")}
            />
            <div
              className="absolute inset-y-0 right-0 w-1/3 z-10"
              onClick={() => tapPhoto("right")}
            />
            <div className="absolute top-3 left-0 right-0 flex justify-center gap-1 z-10">
              {candidate.photos.map((_, i) => (
                <div
                  key={i}
                  className={`h-1 rounded-full transition-all ${
                    i === photoIdx ? "w-6 bg-white" : "w-3 bg-white/50"
                  }`}
                />
              ))}
            </div>
          </>
        )}

        {isTop && onReport && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              onReport();
            }}
            className="absolute top-3 right-3 z-20 w-8 h-8 rounded-full bg-black/40 text-white flex items-center justify-center text-sm"
            title="Report this profile"
            aria-label="Report this profile"
          >
            ⋯
          </button>
        )}

        <motion.div
          style={{ opacity: likeOpacity }}
          className="absolute top-8 left-8 border-4 border-green-400 text-green-400 font-bold text-2xl px-3 py-1 rounded-lg rotate-[-12deg] pointer-events-none"
        >
          LIKE
        </motion.div>
        <motion.div
          style={{ opacity: passOpacity }}
          className="absolute top-8 right-8 border-4 border-red-400 text-red-400 font-bold text-2xl px-3 py-1 rounded-lg rotate-[12deg] pointer-events-none"
        >
          PASS
        </motion.div>

        <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/80 via-black/40 to-transparent p-5 pt-16 pointer-events-none">
          <h2 className="text-white text-2xl font-bold">
            {candidate.name}, {candidate.age}
          </h2>
          {candidate.city && (
            <p className="text-white/80 text-sm mt-0.5">{candidate.city}</p>
          )}
          {candidate.bio && (
            <p className="text-white/90 text-sm mt-2 line-clamp-2">
              {candidate.bio}
            </p>
          )}
          {candidate.sharedInterests.length > 0 && (
            <div className="flex flex-wrap gap-1.5 mt-3">
              {candidate.sharedInterests.map((interest) => (
                <span
                  key={interest}
                  className="bg-rose-500/80 text-white text-xs px-2.5 py-1 rounded-full"
                >
                  {interest}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>
    </motion.div>
  );
}
