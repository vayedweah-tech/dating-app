"use client";

import { motion } from "framer-motion";

const STEPS = ["Basic Info", "Photos", "Interests", "Video"];

export function ProgressBar({ currentStep }: { currentStep: number }) {
  return (
    <div className="w-full max-w-md mx-auto mb-8">
      <div className="flex justify-between mb-2">
        {STEPS.map((label, i) => {
          const stepNum = i + 1;
          const active = stepNum === currentStep;
          const done = stepNum < currentStep;
          return (
            <div key={label} className="flex flex-col items-center flex-1">
              <motion.div
                animate={{
                  scale: active ? 1.1 : 1,
                  backgroundColor: done || active ? "#f43f5e" : "#e5e7eb",
                }}
                className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold text-white"
              >
                {done ? "✓" : stepNum}
              </motion.div>
              <span
                className={`text-[10px] mt-1 text-center ${
                  active ? "text-rose-600 font-medium" : "text-gray-400"
                }`}
              >
                {label}
              </span>
            </div>
          );
        })}
      </div>
      <div className="h-1 bg-gray-200 rounded-full overflow-hidden">
        <motion.div
          className="h-full bg-rose-500"
          animate={{ width: `${((currentStep - 1) / (STEPS.length - 1)) * 100}%` }}
          transition={{ type: "spring", stiffness: 300, damping: 30 }}
        />
      </div>
    </div>
  );
}
