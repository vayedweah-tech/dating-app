"use client";

import { useCallback, useEffect, useState } from "react";

type PendingUser = {
  id: string;
  whatsappNumber: string;
  email: string | null;
  gender: string;
  createdAt: string;
  profile: {
    name: string | null;
    bio: string | null;
    city: string | null;
    photos: string[];
    videoVerificationUrl: string | null;
  } | null;
};

export function VerificationQueue() {
  const [users, setUsers] = useState<PendingUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [rejectReason, setRejectReason] = useState<Record<string, string>>({});
  const [acting, setActing] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await fetch("/api/admin/verifications");
    const data = await res.json();
    setUsers(data.users ?? []);
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function approve(userId: string) {
    setActing(userId);
    await fetch(`/api/admin/verifications/${userId}/approve`, { method: "POST" });
    await load();
    setActing(null);
  }

  async function reject(userId: string) {
    setActing(userId);
    await fetch(`/api/admin/verifications/${userId}/reject`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reason: rejectReason[userId] ?? "" }),
    });
    await load();
    setActing(null);
  }

  if (loading) {
    return <p className="text-gray-400 animate-pulse">Loading queue…</p>;
  }

  if (users.length === 0) {
    return (
      <p className="text-gray-500 text-center py-12">
        No pending verifications. All caught up!
      </p>
    );
  }

  return (
    <div className="space-y-6">
      {users.map((user) => (
        <div
          key={user.id}
          className="bg-white rounded-2xl shadow-lg overflow-hidden"
        >
          <div className="p-4 border-b border-gray-100">
            <h3 className="font-semibold text-gray-800">
              {user.profile?.name ?? "Unknown"}
            </h3>
            <p className="text-sm text-gray-500">
              {user.profile?.city} · {user.gender} ·{" "}
              {user.email ?? user.whatsappNumber}
            </p>
            {user.profile?.bio && (
              <p className="text-sm text-gray-600 mt-2">{user.profile.bio}</p>
            )}
          </div>

          {user.profile?.photos && user.profile.photos.length > 0 && (
            <div className="flex gap-2 p-4 overflow-x-auto">
              {user.profile.photos.map((url, i) => (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  key={i}
                  src={url}
                  alt=""
                  className="w-24 h-32 object-cover rounded-lg flex-shrink-0"
                />
              ))}
            </div>
          )}

          {user.profile?.videoVerificationUrl && (
            <div className="px-4 pb-4">
              <p className="text-xs font-medium text-gray-500 mb-2">
                Verification video
              </p>
              <video
                src={user.profile.videoVerificationUrl}
                controls
                className="w-full max-h-48 rounded-lg bg-black"
              />
            </div>
          )}

          <div className="p-4 bg-gray-50 flex flex-col sm:flex-row gap-3">
            <button
              onClick={() => approve(user.id)}
              disabled={acting === user.id}
              className="flex-1 bg-green-500 hover:bg-green-600 text-white font-semibold rounded-xl py-2.5 disabled:opacity-50"
            >
              Approve
            </button>
            <input
              value={rejectReason[user.id] ?? ""}
              onChange={(e) =>
                setRejectReason((prev) => ({
                  ...prev,
                  [user.id]: e.target.value,
                }))
              }
              placeholder="Rejection reason (optional)"
              className="flex-1 rounded-xl border border-gray-200 px-3 py-2 text-sm"
            />
            <button
              onClick={() => reject(user.id)}
              disabled={acting === user.id}
              className="flex-1 bg-red-500 hover:bg-red-600 text-white font-semibold rounded-xl py-2.5 disabled:opacity-50"
            >
              Reject
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}
