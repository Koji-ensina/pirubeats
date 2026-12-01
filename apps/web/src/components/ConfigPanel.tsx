"use client";

import { useEffect, useState } from "react";
import { RULES, type GameMode, type PublicRoomState, type RoomConfig } from "@cronobeat/shared";
import { fetchDecks, FALLBACK_DECKS, type DeckInfo } from "@/lib/decks";

const MODES: { id: GameMode; name: string; desc: string }[] = [
  { id: "beforeAfter", name: "Rápido", desc: "O ano da música é antes ou depois de…?" },
  { id: "classic", name: "Carioquinha", desc: "Um por vez, com fichas, desafios e roubo de cartas." },
  { id: "together", name: "Todos Juntos", desc: "Todos posicionam a mesma música ao mesmo tempo." },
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
  const isThemed = (d: DeckInfo) => d.kind === "genre" || d.kind === "decade";
  const plainDecks = decks.filter((d) => !isThemed(d));
  const genres = decks.filter((d) => d.kind === "genre");
  const decades = decks.filter((d) => d.kind === "decade");
  const deckKnown = plainDecks.some((d) => d.id === cfg.deckId);
  const themedOn = decks.some((d) => isThemed(d) && d.id === cfg.deckId);
  const themedLabel = (d: DeckInfo) =>
    d.available === false ? `${d.name} (${d.count} músicas, poucas: mínimo ${d.minSongs})` : `${d.name} (${d.count} músicas)`;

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
        <select className="input" value={themedOn ? "" : cfg.deckId} onChange={(e) => onChange({ deckId: e.target.value })}>
          {themedOn && <option value="" disabled>Escolhido abaixo (gênero ou época)</option>}
          {plainDecks.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
              {d.count ? ` (${d.count} músicas)` : ""}
            </option>
          ))}
          {!deckKnown && !themedOn && <option value={cfg.deckId}>{cfg.deckId === "basic" ? "Lista básica" : "Sua playlist"}</option>}
        </select>
      </label>
      {genres.length > 0 && (
        <label className="field">
          <span className="field-label">Ou só um gênero</span>
          <select className="input" value={genres.some((d) => d.id === cfg.deckId) ? cfg.deckId : ""} onChange={(e) => onChange({ deckId: e.target.value || "basic" })}>
            <option value="">Todos os gêneros</option>
            {genres.map((d) => (
              <option key={d.id} value={d.id} disabled={d.available === false}>
                {themedLabel(d)}
              </option>
            ))}
          </select>
        </label>
      )}
      {decades.length > 0 && (
        <label className="field">
          <span className="field-label">Ou só uma época</span>
          <select className="input" value={decades.some((d) => d.id === cfg.deckId) ? cfg.deckId : ""} onChange={(e) => onChange({ deckId: e.target.value || "basic" })}>
            <option value="">Todas as épocas</option>
            {decades.map((d) => (
              <option key={d.id} value={d.id} disabled={d.available === false}>
                {themedLabel(d)}
              </option>
            ))}
          </select>
        </label>
      )}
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
