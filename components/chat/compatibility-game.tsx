"use client";

import { AnimatePresence, motion } from "framer-motion";
import { useCallback, useEffect, useState } from "react";

type Question = { id: string; optionA: string; optionB: string };

type GameState = {
  questions: Question[];
  myAnswers: Record<string, string>;
  iAnswered: boolean;
  theyAnswered: boolean;
  theirAnswers: Record<string, string> | null;
  compatibility: number | null;
};

type Props = {
  matchId: string;
  otherName: string;
  open: boolean;
  onClose: () => void;
};

export function CompatibilityGame({ matchId, otherName, open, onClose }: Props) {
  const [state, setState] = useState<GameState | null>(null);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [idx, setIdx] = useState(0);
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch(`/api/chat/${matchId}/game`);
    if (!res.ok) return;
    const data = (await res.json()) as GameState;
    setState(data);
    setDraft(data.myAnswers);
    setIdx(0);
  }, [matchId]);

  useEffect(() => {
    if (open) load();
  }, [open, load]);

  async function answer(questionId: string, choice: string) {
    const next = { ...draft, [questionId]: choice };
    setDraft(next);

    if (state && idx < state.questions.length - 1) {
      setIdx(idx + 1);
      return;
    }

    // Last question answered — submit all
    setSubmitting(true);
    await fetch(`/api/chat/${matchId}/game`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ answers: next }),
    });
    setSubmitting(false);
    await load();
  }

  if (!open) return null;

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
        onClick={onClose}
      >
        <motion.div
          initial={{ scale: 0.9, y: 20 }}
          animate={{ scale: 1, y: 0 }}
          className="bg-white rounded-3xl p-6 max-w-sm w-full max-h-[85vh] overflow-y-auto"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-bold text-gray-800">This or That</h3>
            <button onClick={onClose} className="text-gray-400 text-xl" aria-label="Close">
              ×
            </button>
          </div>

          {!state ? (
            <p className="text-gray-400 text-sm py-8 text-center animate-pulse">
              Loading…
            </p>
          ) : state.compatibility !== null ? (
            <ResultsView state={state} otherName={otherName} />
          ) : state.iAnswered ? (
            <div className="text-center py-8">
              <div className="text-4xl mb-3">⏳</div>
              <p className="text-gray-700 font-medium">You&apos;re done!</p>
              <p className="text-sm text-gray-500 mt-1">
                Waiting for {otherName} to finish. Results unlock when you both answer.
              </p>
            </div>
          ) : (
            <QuestionView
              question={state.questions[idx]}
              index={idx}
              total={state.questions.length}
              onAnswer={answer}
              disabled={submitting}
            />
          )}
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}

function QuestionView({
  question,
  index,
  total,
  onAnswer,
  disabled,
}: {
  question: Question;
  index: number;
  total: number;
  onAnswer: (id: string, choice: string) => void;
  disabled: boolean;
}) {
  return (
    <div>
      <div className="h-1 bg-gray-100 rounded-full mb-6 overflow-hidden">
        <div
          className="h-full bg-rose-500 rounded-full transition-all"
          style={{ width: `${(index / total) * 100}%` }}
        />
      </div>
      <p className="text-center text-xs text-gray-400 mb-4">
        {index + 1} of {total}
      </p>

      <AnimatePresence mode="wait">
        <motion.div
          key={question.id}
          initial={{ opacity: 0, x: 30 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -30 }}
          className="space-y-3"
        >
          <button
            onClick={() => onAnswer(question.id, "A")}
            disabled={disabled}
            className="w-full py-5 rounded-2xl border-2 border-gray-200 hover:border-rose-400 hover:bg-rose-50 text-lg font-medium text-gray-800 transition-colors"
          >
            {question.optionA}
          </button>
          <p className="text-center text-xs text-gray-400 font-medium">or</p>
          <button
            onClick={() => onAnswer(question.id, "B")}
            disabled={disabled}
            className="w-full py-5 rounded-2xl border-2 border-gray-200 hover:border-rose-400 hover:bg-rose-50 text-lg font-medium text-gray-800 transition-colors"
          >
            {question.optionB}
          </button>
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

function ResultsView({
  state,
  otherName,
}: {
  state: GameState;
  otherName: string;
}) {
  return (
    <div>
      <div className="text-center mb-6">
        <motion.div
          initial={{ scale: 0 }}
          animate={{ scale: 1 }}
          transition={{ type: "spring", stiffness: 200 }}
          className="inline-flex items-center justify-center w-24 h-24 rounded-full bg-gradient-to-br from-rose-400 to-rose-600 text-white"
        >
          <span className="text-2xl font-bold">{state.compatibility}%</span>
        </motion.div>
        <p className="text-gray-700 font-medium mt-3">compatible</p>
      </div>

      <div className="space-y-2">
        {state.questions.map((q) => {
          const mine = state.myAnswers[q.id];
          const theirs = state.theirAnswers?.[q.id];
          const same = mine === theirs;
          return (
            <div
              key={q.id}
              className={`rounded-xl px-3 py-2.5 text-sm ${
                same ? "bg-green-50" : "bg-gray-50"
              }`}
            >
              <div className="flex justify-between items-center gap-2">
                <span className="text-gray-600 text-xs">You</span>
                <span className="font-medium text-gray-800 text-xs">
                  {mine === "A" ? q.optionA : q.optionB}
                </span>
              </div>
              <div className="flex justify-between items-center gap-2 mt-0.5">
                <span className="text-gray-600 text-xs">{otherName}</span>
                <span className="font-medium text-gray-800 text-xs">
                  {theirs === "A" ? q.optionA : q.optionB}
                  {same && " ✨"}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
