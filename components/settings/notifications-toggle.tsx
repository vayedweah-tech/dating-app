"use client";

import { useCallback, useEffect, useState } from "react";

function urlBase64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, "+").replace(/_/g, "/"));
  const bytes = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

type Status = "unsupported" | "loading" | "off" | "on" | "denied";

export function NotificationsToggle() {
  const [status, setStatus] = useState<Status>("loading");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const vapidKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;

  const refresh = useCallback(async () => {
    if (
      typeof window === "undefined" ||
      !("serviceWorker" in navigator) ||
      !("PushManager" in window) ||
      !vapidKey
    ) {
      setStatus("unsupported");
      return;
    }
    if (Notification.permission === "denied") {
      setStatus("denied");
      return;
    }
    const registration = await navigator.serviceWorker.ready;
    const subscription = await registration.pushManager.getSubscription();
    setStatus(subscription ? "on" : "off");
  }, [vapidKey]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  async function enable() {
    setBusy(true);
    setError("");
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setStatus(permission === "denied" ? "denied" : "off");
        return;
      }

      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapidKey!),
      });

      const json = subscription.toJSON();
      const res = await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          endpoint: subscription.endpoint,
          keys: { p256dh: json.keys?.p256dh, auth: json.keys?.auth },
        }),
      });
      if (!res.ok) throw new Error("Failed to save subscription");

      setStatus("on");
    } catch (e) {
      console.warn("[Push] Enable failed:", e);
      setError("Could not enable notifications. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function disable() {
    setBusy(true);
    setError("");
    try {
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.getSubscription();
      if (subscription) {
        await fetch("/api/push/unsubscribe", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ endpoint: subscription.endpoint }),
        });
        await subscription.unsubscribe();
      }
      setStatus("off");
    } catch (e) {
      console.warn("[Push] Disable failed:", e);
      setError("Could not disable notifications.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="border border-gray-100 rounded-2xl p-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="font-semibold text-gray-800">Push notifications</h2>
          <p className="text-sm text-gray-500 mt-1">
            Get notified about new matches and messages.
          </p>
        </div>

        {status === "loading" && (
          <span className="text-xs text-gray-400">…</span>
        )}
        {status === "unsupported" && (
          <span className="text-xs text-gray-400">Not supported</span>
        )}
        {status === "denied" && (
          <span className="text-xs text-red-500">Blocked in browser</span>
        )}
        {(status === "on" || status === "off") && (
          <button
            onClick={status === "on" ? disable : enable}
            disabled={busy}
            role="switch"
            aria-checked={status === "on"}
            className={`relative w-12 h-7 rounded-full transition-colors flex-shrink-0 ${
              status === "on" ? "bg-rose-500" : "bg-gray-200"
            } disabled:opacity-50`}
          >
            <span
              className={`absolute top-0.5 w-6 h-6 bg-white rounded-full shadow transition-transform ${
                status === "on" ? "translate-x-5" : "translate-x-0.5"
              }`}
            />
          </button>
        )}
      </div>
      {error && (
        <p className="text-sm text-red-600 bg-red-50 rounded-lg px-3 py-2 mt-3">
          {error}
        </p>
      )}
    </section>
  );
}
