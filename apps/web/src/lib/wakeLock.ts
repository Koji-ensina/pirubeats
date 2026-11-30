"use client";

import { useEffect } from "react";

interface WakeLockSentinelLike {
  release(): Promise<void>;
}

/** Mantém a tela ligada enquanto `active`, re-adquirindo quando a aba volta a ficar visível. */
export function useWakeLock(active: boolean): void {
  useEffect(() => {
    if (!active) return;
    let sentinel: WakeLockSentinelLike | null = null;
    let cancelled = false;
    const nav = navigator as Navigator & { wakeLock?: { request(type: "screen"): Promise<WakeLockSentinelLike> } };

    const acquire = async () => {
      if (!nav.wakeLock || document.visibilityState !== "visible" || sentinel) return;
      try {
        const s = await nav.wakeLock.request("screen");
        if (cancelled) {
          void s.release();
          return;
        }
        sentinel = s;
        (s as unknown as EventTarget).addEventListener?.("release", () => {
          sentinel = null;
        });
      } catch {
        /* bateria fraca / não permitido */
      }
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") void acquire();
    };
    void acquire();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisible);
      void sentinel?.release();
      sentinel = null;
    };
  }, [active]);
}
