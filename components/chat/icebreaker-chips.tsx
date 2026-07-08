"use client";

type Props = {
  prompts: { id: string; prompt: string }[];
  onUse: (prompt: string, icebreakerId: string) => void;
  onSend: (prompt: string, icebreakerId: string) => void;
  onDismiss: () => void;
};

export function IcebreakerChips({ prompts, onUse, onSend, onDismiss }: Props) {
  if (prompts.length === 0) return null;

  return (
    <div className="px-4 py-3 bg-rose-50/70 border-t border-rose-100">
      <div className="flex items-center justify-between mb-2">
        <p className="text-xs font-medium text-rose-700">
          Break the ice — tap to use, long-press icon to send
        </p>
        <button
          onClick={onDismiss}
          className="text-xs text-rose-400 hover:text-rose-600"
          aria-label="Dismiss icebreakers"
        >
          ✕
        </button>
      </div>
      <div className="flex gap-2 overflow-x-auto pb-1">
        {prompts.map((p) => (
          <div
            key={p.id}
            className="flex items-center gap-1 bg-white border border-rose-200 rounded-full pl-3 pr-1 py-1 flex-shrink-0"
          >
            <button
              onClick={() => onUse(p.prompt, p.id)}
              className="text-xs text-gray-700 max-w-[240px] truncate"
              title={p.prompt}
            >
              {p.prompt}
            </button>
            <button
              onClick={() => onSend(p.prompt, p.id)}
              className="w-6 h-6 rounded-full bg-rose-500 text-white text-xs flex items-center justify-center flex-shrink-0"
              title="Send now"
              aria-label="Send icebreaker"
            >
              ➤
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
