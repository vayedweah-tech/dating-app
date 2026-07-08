"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ReportModal } from "@/components/report/report-modal";

type Props = {
  matchId: string;
  otherUserId: string;
  otherName: string;
};

export function ChatMenu({ matchId, otherUserId, otherName }: Props) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [unmatching, setUnmatching] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function onClickOutside(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", onClickOutside);
    return () => document.removeEventListener("mousedown", onClickOutside);
  }, []);

  async function unmatch() {
    if (!window.confirm(`Unmatch ${otherName}? This can't be undone.`)) return;
    setUnmatching(true);
    const res = await fetch(`/api/matches/${matchId}/unmatch`, {
      method: "POST",
    });
    setUnmatching(false);
    if (res.ok) {
      router.push("/matches");
      router.refresh();
    }
  }

  return (
    <div className="relative" ref={menuRef}>
      <button
        onClick={() => setOpen((o) => !o)}
        className="w-8 h-8 rounded-full flex items-center justify-center text-gray-400 hover:bg-gray-50"
        aria-label="Chat options"
      >
        ⋮
      </button>

      {open && (
        <div className="absolute right-0 top-10 z-30 bg-white rounded-xl shadow-lg border border-gray-100 py-1 w-44">
          <button
            onClick={() => {
              setOpen(false);
              setReportOpen(true);
            }}
            className="w-full text-left px-4 py-2.5 text-sm text-gray-700 hover:bg-gray-50"
          >
            🚩 Report {otherName}
          </button>
          <button
            onClick={() => {
              setOpen(false);
              unmatch();
            }}
            disabled={unmatching}
            className="w-full text-left px-4 py-2.5 text-sm text-red-600 hover:bg-red-50 disabled:opacity-50"
          >
            💔 Unmatch
          </button>
        </div>
      )}

      <ReportModal
        open={reportOpen}
        reportedId={otherUserId}
        reportedName={otherName}
        onClose={() => setReportOpen(false)}
        onBlocked={() => {
          router.push("/matches");
          router.refresh();
        }}
      />
    </div>
  );
}
