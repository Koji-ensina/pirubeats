"use client";

import { motion } from "motion/react";
import type { PublicRoomState } from "@cronobeat/shared";
import { Avatar } from "./Avatar";
import { Timeline } from "./Timeline";
import { useGame } from "@/lib/GameProvider";
import { useReducedMotion } from "@/lib/clock";

export function EndScreen({ state, meId }: { state: PublicRoomState; meId: string | null }) {
  const { conn, leave } = useGame();
  const reduced = useReducedMotion();
  const winner = state.players.find((p) => p.id === state.winnerId);
  const me = state.players.find((p) => p.id === meId);
  const ranking = [...state.players].sort((a, b) => b.timeline.length - a.timeline.length || b.tokens - a.tokens);

  return (
    <main className="screen end stack-lg">
      <header className="winner">
        <motion.div initial={reduced ? false : { scale: 0, rotate: -180 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: "spring", stiffness: 120, damping: 12 }} className="winner-disc">
          {winner ? <Avatar avatar={winner.avatar} name={winner.nickname} size={92} /> : <span>🏆</span>}
        </motion.div>
        <p className="eyebrow">{state.endReason === "deckExhausted" ? "Acabaram as músicas" : "Fim de jogo"}</p>
        <h1 className="h1 winner-name">{winner ? `${winner.id === meId ? "Você venceu" : `${winner.nickname} venceu`}! 🏆` : "Fim da partida"}</h1>
        {winner && (
          <p className="muted">
            {winner.timeline.length} cartas · {winner.tokens} fichas
          </p>
        )}
      </header>

      <section className="stack" aria-label="Linhas do tempo de todos">
        {ranking.map((p, i) => (
          <article key={p.id} className="end-line">
            <h2 className="end-line-head">
              <span className="rank">{i + 1}º</span>
              <Avatar avatar={p.avatar} name={p.nickname} size={28} />
              <span>
                {p.nickname}
                {p.id === meId ? " (você)" : ""}
              </span>
              <span className="muted">· {p.timeline.length} cartas</span>
            </h2>
            <Timeline cards={p.timeline} label={`Linha do tempo de ${p.nickname}`} />
          </article>
        ))}
      </section>

      <div className="sticky-actions">
        {me?.isDj ? (
          <button className="btn btn-primary btn-lg" onClick={() => conn?.send("rematch", {})}>
            Jogar de novo
          </button>
        ) : (
          <p className="muted center" role="status">
            Esperando o DJ começar outra partida…
          </p>
        )}
        <button className="btn btn-link" onClick={leave}>
          Sair da sala
        </button>
      </div>
    </main>
  );
}
