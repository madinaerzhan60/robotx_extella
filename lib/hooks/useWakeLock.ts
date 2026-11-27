"use client";
import { useEffect, useState } from "react";
export function useWakeLock() {
  const [status, setStatus] = useState("Unavailable");
  useEffect(() => {
    let lock: WakeLockSentinel | undefined;
    let disposed = false;
    async function acquire() {
      if (!("wakeLock" in navigator)) return;
      try {
        const acquired = await navigator.wakeLock.request("screen");
        if (disposed) {
          await acquired.release();
          return;
        }
        lock = acquired;
        setStatus("Screen awake");
        lock.addEventListener("release", () => setStatus("Screen may sleep"));
      } catch {
        setStatus("Screen may sleep");
      }
    }
    const visible = () => {
      if (document.visibilityState === "visible") void acquire();
    };
    void acquire();
    document.addEventListener("visibilitychange", visible);
    return () => {
      disposed = true;
      document.removeEventListener("visibilitychange", visible);
      void lock?.release();
    };
  }, []);
  return status;
}
