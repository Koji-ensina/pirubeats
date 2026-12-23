"use client";

import { useEffect, useState } from "react";

/** Segundos que faltam até `endsAt` (relógio do servidor, corrigido por `clockOffset`). Null sem prazo. */
export function useCountdown(endsAt: number | null | undefined, clockOffset: number): number | null {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (endsAt == null) return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, [endsAt]);
  if (endsAt == null) return null;
  return Math.max(0, Math.ceil((endsAt - (now + clockOffset)) / 1000));
}
