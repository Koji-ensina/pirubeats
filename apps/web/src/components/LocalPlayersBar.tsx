"use client";

import type { PublicRoomState } from "@cronobeat/shared";
import { Avatar } from "./Avatar";
import { useGame } from "@/lib/GameProvider";

/**
 * Barra "Quem está jogando neste celular": só aparece quando há mais de um perfil no aparelho.
 * Tocar num perfil passa a tela (e os controles) para ele.
 */
export function LocalPlayersBar({ state }: { state: PublicRoomState }) {
  const { snapshot, localIds, switchTo } = useGame();
  const meId = snapshot.playerId;
  const inRound = state.phase === "turn" || state.phase === "challenge";
  const simultaneous = state.config.mode !== "classic";
  const answered = state.answered ?? [];
  const locals = localIds
    .map((id) => state.players.find((p) => p.id === id))
    .filter((p): p is NonNullable<typeof p> => !!p);

  // Classic: a vez é de um perfil deste celular que não é o da tela → avisa para passar o aparelho.
  const turnLocal =
    state.phase === "turn" && !simultaneous && state.activePlayerId && state.activePlayerId !== meId
      ? locals.find((p) => p.id === state.activePlayerId)
      : undefined;

  return (
    <section className="local-bar" aria-label="Quem está jogando neste celular">
      {turnLocal && (
        <div className="local-pass" role="status">
          <span>
            📲 Passe o celular para <strong>{turnLocal.nickname}</strong>: é a vez dessa pessoa!
          </span>
          <button className="btn btn-primary" onClick={() => switchTo(turnLocal.id)}>
            Sou o {turnLocal.nickname}
          </button>
        </div>
      )}
      <p className="local-title">Quem está jogando neste celular</p>
      <ul className="local-list">
        {locals.map((p) => {
          const isMe = p.id === meId;
          const isTurn = inRound && !simultaneous && p.id === state.activePlayerId;
          const pending = inRound && simultaneous && !answered.includes(p.id) && !p.isDj;
          return (
            <li key={p.id}>
              <button
                className={`local-chip ${isMe ? "local-on" : ""} ${isTurn ? "local-turn" : ""}`}
                aria-pressed={isMe}
                onClick={() => switchTo(p.id)}
              >
                <Avatar avatar={p.avatar} name={p.nickname} size={28} />
                <span>{p.nickname}</span>
                {p.isDj && <span className="chip chip-dj">DJ</span>}
                {isTurn && <span aria-label="é a vez desta pessoa">🎯</span>}
                {pending && <span aria-label="ainda não respondeu">⏳</span>}
                {inRound && simultaneous && answered.includes(p.id) && <span aria-label="já respondeu">✓</span>}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
