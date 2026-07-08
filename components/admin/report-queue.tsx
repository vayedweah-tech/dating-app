"use client";

import { useCallback, useEffect, useState } from "react";

type ReportItem = {
  id: string;
  reason: string;
  detail: string | null;
  createdAt: string;
  reporter: { id: string; name: string; contact: string };
  reported: {
    id: string;
    name: string;
    photo: string | null;
    contact: string;
    role: string;
    suspendedUntil: string | null;
  };
};

const ACTIONS = [
  { id: "dismiss", label: "Dismiss", className: "bg-gray-500 hover:bg-gray-600" },
  { id: "warn", label: "Warn", className: "bg-amber-500 hover:bg-amber-600" },
  { id: "suspend", label: "Suspend 7d", className: "bg-orange-600 hover:bg-orange-700" },
  { id: "ban", label: "Ban", className: "bg-red-600 hover:bg-red-700" },
] as const;

export function ReportQueue() {
  const [reports, setReports] = useState<ReportItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [acting, setActing] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await fetch("/api/admin/reports");
    const data = await res.json();
    setReports(data.reports ?? []);
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function act(reportId: string, action: string) {
    if (
      (action === "ban" || action === "suspend") &&
      !window.confirm(`Are you sure you want to ${action} this user?`)
    ) {
      return;
    }
    setActing(reportId);
    await fetch(`/api/admin/reports/${reportId}/action`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
    });
    await load();
    setActing(null);
  }

  if (loading) {
    return <p className="text-gray-400 animate-pulse">Loading reports…</p>;
  }

  if (reports.length === 0) {
    return (
      <p className="text-gray-500 text-center py-12">
        No pending reports. All clear!
      </p>
    );
  }

  return (
    <div className="space-y-4">
      {reports.map((r) => (
        <div key={r.id} className="bg-white rounded-2xl shadow p-4">
          <div className="flex items-start gap-3">
            {r.reported.photo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={r.reported.photo}
                alt=""
                className="w-14 h-14 rounded-xl object-cover flex-shrink-0"
              />
            ) : (
              <div className="w-14 h-14 rounded-xl bg-gray-100 flex-shrink-0" />
            )}
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="font-semibold text-gray-800">
                  {r.reported.name}
                </h3>
                <span className="text-xs bg-red-50 text-red-700 px-2 py-0.5 rounded-full">
                  {r.reason}
                </span>
                {r.reported.role === "BANNED" && (
                  <span className="text-xs bg-gray-800 text-white px-2 py-0.5 rounded-full">
                    Banned
                  </span>
                )}
                {r.reported.suspendedUntil &&
                  new Date(r.reported.suspendedUntil) > new Date() && (
                    <span className="text-xs bg-orange-100 text-orange-700 px-2 py-0.5 rounded-full">
                      Suspended
                    </span>
                  )}
              </div>
              <p className="text-xs text-gray-500 mt-0.5">
                {r.reported.contact}
              </p>
              {r.detail && (
                <p className="text-sm text-gray-600 mt-2 bg-gray-50 rounded-lg px-3 py-2">
                  &ldquo;{r.detail}&rdquo;
                </p>
              )}
              <p className="text-xs text-gray-400 mt-2">
                Reported by {r.reporter.name} ({r.reporter.contact}) ·{" "}
                {new Date(r.createdAt).toLocaleString()}
              </p>
            </div>
          </div>

          <div className="flex gap-2 mt-3 flex-wrap">
            {ACTIONS.map((a) => (
              <button
                key={a.id}
                onClick={() => act(r.id, a.id)}
                disabled={acting === r.id}
                className={`px-4 py-2 text-sm text-white font-medium rounded-xl disabled:opacity-50 ${a.className}`}
              >
                {a.label}
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
