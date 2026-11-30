"use client";

import { useCountdown } from "@/lib/clock";

interface Props {
  endsAt: number | undefined;
  clockOffset: number;
  /** Duração total da fase em segundos (para o anel). */
  total: number;
  label?: string;
}

/** Cronômetro em anel; avisa em vermelho nos últimos 5 s. */
export function Countdown({ endsAt, clockOffset, total, label = "Tempo" }: Props) {
  const left = useCountdown(endsAt, clockOffset);
  if (left === null) return null;
  const frac = Math.max(0, Math.min(1, left / total));
  const secs = Math.ceil(left);
  const r = 22;
  const c = 2 * Math.PI * r;
  return (
    <div className={`countdown ${secs <= 5 ? "countdown-low" : ""}`} role="timer" aria-label={`${label}: ${secs} segundos`}>
      <svg viewBox="0 0 52 52" width="52" height="52" aria-hidden="true">
        <circle cx="26" cy="26" r={r} className="cd-track" />
        <circle cx="26" cy="26" r={r} className="cd-bar" strokeDasharray={c} strokeDashoffset={c * (1 - frac)} transform="rotate(-90 26 26)" />
      </svg>
      <span className="cd-num">{secs}</span>
    </div>
  );
}
