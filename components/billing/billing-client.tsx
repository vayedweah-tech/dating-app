"use client";

import { useState } from "react";

type Props = {
  premium: boolean;
  status: string;
  expiresAt: string | null;
};

export function BillingClient({ premium, status, expiresAt }: Props) {
  const [loading, setLoading] = useState<"checkout" | "portal" | null>(null);
  const [error, setError] = useState("");

  async function go(kind: "checkout" | "portal") {
    setLoading(kind);
    setError("");
    const res =
      kind === "checkout"
        ? await fetch("/api/billing/create-checkout", { method: "POST" })
        : await fetch("/api/billing/portal");
    const data = await res.json();
    if (!res.ok || !data.url) {
      setError(data.error ?? "Something went wrong");
      setLoading(null);
      return;
    }
    window.location.href = data.url;
  }

  return (
    <div className="space-y-4">
      {error && (
        <p className="text-sm text-red-600 bg-red-50 rounded-lg px-3 py-2">{error}</p>
      )}

      <div
        className={`rounded-2xl p-5 border ${
          premium
            ? "border-amber-200 bg-gradient-to-br from-amber-50 to-rose-50"
            : "border-gray-100 bg-gray-50"
        }`}
      >
        <p className="text-xs uppercase tracking-wide text-gray-400 font-semibold">
          Current plan
        </p>
        <p className="text-2xl font-bold text-gray-800 mt-1">
          {premium ? "⭐ Kindred Premium" : "Kindred Free"}
        </p>
        {status === "CANCELLED" && expiresAt && (
          <p className="text-sm text-amber-700 mt-1">
            Cancelled — premium access until{" "}
            {new Date(expiresAt).toLocaleDateString()}
          </p>
        )}
        {status === "PREMIUM" && expiresAt && (
          <p className="text-sm text-gray-500 mt-1">
            Renews {new Date(expiresAt).toLocaleDateString()}
          </p>
        )}
      </div>

      {premium ? (
        <button
          onClick={() => go("portal")}
          disabled={loading !== null}
          className="w-full border border-gray-200 text-gray-700 font-semibold rounded-xl py-3.5 hover:bg-gray-50 disabled:opacity-50"
        >
          {loading === "portal" ? "Opening…" : "Manage subscription"}
        </button>
      ) : (
        <button
          onClick={() => go("checkout")}
          disabled={loading !== null}
          className="w-full bg-gradient-to-r from-rose-500 to-amber-500 hover:from-rose-600 hover:to-amber-600 text-white font-bold rounded-xl py-3.5 disabled:opacity-50"
        >
          {loading === "checkout" ? "Redirecting…" : "Upgrade to Premium — $9.99/mo"}
        </button>
      )}
    </div>
  );
}
