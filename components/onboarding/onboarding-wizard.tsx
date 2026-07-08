"use client";

import { AnimatePresence, motion } from "framer-motion";
import { useRouter } from "next/navigation";
import { useCallback, useState } from "react";
import { Gender, GenderPreference } from "@prisma/client";
import { ProgressBar } from "./progress-bar";
import { StepBasicInfo } from "./step-basic-info";
import { StepPhotos } from "./step-photos";
import { StepInterests } from "./step-interests";
import { StepVideo } from "./step-video";

export type OnboardingState = {
  step: number;
  verifiedStatus: string;
  rejectionReason?: string | null;
  profile: {
    name: string | null;
    bio: string | null;
    city: string | null;
    photos: string[];
    videoVerificationUrl: string | null;
  } | null;
  gender: Gender;
  genderPreferences: GenderPreference[];
  interests: {
    id: string;
    name: string;
    category: string;
    rank: number | null;
  }[];
};

function stepFromDb(dbStep: number, verifiedStatus: string): number {
  if (verifiedStatus === "PENDING" || verifiedStatus === "VERIFIED") return 5;
  if (dbStep >= 4) return 4;
  return Math.max(1, dbStep + 1);
}

export function OnboardingWizard({ initial }: { initial: OnboardingState }) {
  const router = useRouter();
  const [step, setStep] = useState(() =>
    stepFromDb(initial.step, initial.verifiedStatus)
  );

  const goNext = useCallback(() => setStep((s) => s + 1), []);

  const handleComplete = useCallback(() => {
    router.push("/pending");
    router.refresh();
  }, [router]);

  if (step >= 5 || initial.verifiedStatus === "PENDING") {
    return (
      <div className="text-center py-8">
        <div className="text-5xl mb-4">⏳</div>
        <h2 className="text-2xl font-bold text-gray-800">Under review</h2>
        <p className="text-gray-600 mt-2 max-w-sm mx-auto">
          Your profile is being reviewed. We&apos;ll notify you once you&apos;re verified.
        </p>
        <button
          onClick={() => router.push("/pending")}
          className="mt-6 text-rose-600 font-medium hover:underline"
        >
          Go to status page →
        </button>
      </div>
    );
  }

  return (
    <div>
      <ProgressBar currentStep={step} />

      <AnimatePresence mode="wait">
        <motion.div
          key={step}
          initial={{ opacity: 0, x: 30 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -30 }}
          transition={{ duration: 0.25 }}
        >
          {step === 1 && (
            <StepBasicInfo
              initial={{
                name: initial.profile?.name ?? undefined,
                gender: initial.gender,
                genderPreferences: initial.genderPreferences,
                city: initial.profile?.city ?? undefined,
                bio: initial.profile?.bio ?? undefined,
              }}
              onComplete={goNext}
            />
          )}
          {step === 2 && (
            <StepPhotos
              initialPhotos={initial.profile?.photos ?? []}
              onComplete={goNext}
              onBack={() => setStep(1)}
            />
          )}
          {step === 3 && (
            <StepInterests
              initialInterests={initial.interests}
              onComplete={goNext}
              onBack={() => setStep(2)}
            />
          )}
          {step === 4 && (
            <StepVideo
              onComplete={handleComplete}
              onBack={() => setStep(3)}
            />
          )}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
