"use client";

import { signOut } from "next-auth/react";
import { useState } from "react";

export function DeleteAccountSection() {
  const [confirming, setConfirming] = useState(false);
  const [confirmText, setConfirmText] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState("");

  async function deleteAccount() {
    setDeleting(true);
    setError("");

    const res = await fetch("/api/account", { method: "DELETE" });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setError(data.error ?? "Failed to delete account. Please try again.");
      setDeleting(false);
      return;
    }

    await signOut({ callbackUrl: "/login" });
  }

  return (
    <section className="border border-red-100 rounded-2xl p-4">
      <h2 className="font-semibold text-red-600">Delete account</h2>
      <p className="text-sm text-gray-500 mt-1">
        Permanently deletes your profile, matches, messages, and all uploaded
        media. This cannot be undone.
      </p>

      {error && (
        <p className="text-sm text-red-600 bg-red-50 rounded-lg px-3 py-2 mt-3">
          {error}
        </p>
      )}

      {!confirming ? (
        <button
          onClick={() => setConfirming(true)}
          className="mt-4 border border-red-200 text-red-600 font-medium rounded-xl px-5 py-2.5 hover:bg-red-50"
        >
          Delete my account
        </button>
      ) : (
        <div className="mt-4 space-y-3">
          <p className="text-sm text-gray-700">
            Type <strong>DELETE</strong> to confirm:
          </p>
          <input
            value={confirmText}
            onChange={(e) => setConfirmText(e.target.value)}
            className="w-full rounded-xl border border-gray-200 px-4 py-2.5 focus:outline-none focus:ring-2 focus:ring-red-400"
            placeholder="DELETE"
          />
          <div className="flex gap-3">
            <button
              onClick={() => {
                setConfirming(false);
                setConfirmText("");
              }}
              className="flex-1 border border-gray-200 text-gray-600 font-medium rounded-xl py-2.5"
            >
              Cancel
            </button>
            <button
              onClick={deleteAccount}
              disabled={confirmText !== "DELETE" || deleting}
              className="flex-1 bg-red-600 hover:bg-red-700 disabled:opacity-40 text-white font-semibold rounded-xl py-2.5"
            >
              {deleting ? "Deleting…" : "Delete forever"}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
