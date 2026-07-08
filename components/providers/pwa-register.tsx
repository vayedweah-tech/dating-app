"use client";

import { useEffect } from "react";

/** Registers the PWA service worker once on app load. */
export function PwaRegister() {
  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch((err) => {
        console.warn("[PWA] Service worker registration failed:", err);
      });
    }
  }, []);

  return null;
}
