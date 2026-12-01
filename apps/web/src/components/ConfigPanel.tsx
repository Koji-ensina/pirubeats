"use client";

import { useEffect, useState } from "react";
import { RULES, type GameMode, type PublicRoomState, type RoomConfig } from "@cronobeat/shared";
import { fetchDecks, FALLBACK_DECKS, type DeckInfo } from "@/lib/decks";

const MODES: { id: GameMode; name: string; desc: string }[] = [
  { id: "beforeAfter", name: "Carioquinha", desc: "O clássico: o ano da música é antes ou depois de…?" },
  { id: "classic", name: "Clássico", desc: "Um por vez, com fichas, desafios e roubo de cartas." },
  { id: "together", name: "Rápido", desc: "Todos colocam a mesma música no lugar certo, ao mesmo tempo." },
];

interface Props {
  state: PublicRoomState;
  onChange(c: Partial<RoomConfig>): void;
  onImport(): void;
}

export function ConfigPanel({ state, onChange, onImport }: Props) {
  const cfg = state.config;
  const [decks, setDecks] = useState<DeckInfo[]>(FALLBACK_DECKS);
  useEffect(() => {
    let alive = true;
    void fetchDecks().then((d) => alive && setDecks(d));
    return () => {
      alive = false;
    };
  }, []);
  const deckKnown = decks.some((d) => d.id === cfg.deckId);

  return (
    <div className="stack">
      <fieldset className="field">
        <legend className="field-label">Modo de jogo</legend>
        <div className="mode-list" role="radiogroup" aria-label="Modo de jogo">
          {MODES.map((m) => (
            <button key={m.id} type="button" role="radio" aria-checked={cfg.mode === m.id} className={`mode ${cfg.mode === m.id ? "mode-on" : ""}`} onClick={() => onChange({ mode: m.id })}>
              <span className="mode-name">{m.name}</span>
              <span className="mode-desc">{m.desc}</span>
            </button>
          ))}
        </div>
      </fieldset>

      <label className="field">
        <span className="field-label">Baralho</span>
        <select className="input" value={cfg.deckId} onChange={(e) => onChange({ deckId: e.target.value })}>
          {decks.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
              {d.count ? ` (${d.count} músicas)` : ""}
            </option>
          ))}
          {!deckKnown && <option value={cfg.deckId}>{cfg.deckId === "basic" ? "Lista básica" : "Sua playlist"}</option>}
        </select>
      </label>
      <button type="button" className="btn btn-ghost" onClick={onImport}>
        🎧 Use sua playlist
      </button>

      <Stepper label="Cartas para vencer" value={cfg.targetCards} min={3} max={20} step={1} onChange={(v) => onChange({ targetCards: v })} />
      {(
        <Stepper label="Tempo por jogada" value={cfg.turnSeconds} min={10} max={90} step={5} suffix=" s" onChange={(v) => onChange({ turnSeconds: v })} />
      )}
      <Stepper label="Fichas iniciais" value={cfg.startingTokens} min={0} max={RULES.maxTokens} step={1} onChange={(v) => onChange({ startingTokens: v })} />
    </div>
  );
}

function Stepper({ label, value, min, max, step, suffix = "", onChange }: { label: string; value: number; min: number; max: number; step: number; suffix?: string; onChange(v: number): void }) {
  return (
    <div className="field">
      <span className="field-label" id={`st-${label}`}>
        {label}
      </span>
      <div className="stepper" role="group" aria-labelledby={`st-${label}`}>
        <button type="button" className="btn btn-round" aria-label={`Diminuir ${label}`} disabled={value <= min} onClick={() => onChange(Math.max(min, value - step))}>
          −
        </button>
        <output className="stepper-val">
          {value}
          {suffix}
        </output>
        <button type="button" className="btn btn-round" aria-label={`Aumentar ${label}`} disabled={value >= max} onClick={() => onChange(Math.min(max, value + step))}>
          +
        </button>
      </div>
    </div>
  );
}

export function modeName(m: GameMode): string {
  return MODES.find((x) => x.id === m)?.name ?? m;
}
