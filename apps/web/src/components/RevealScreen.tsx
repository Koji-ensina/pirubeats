"use client";

import { useEffect, useState } from "react";
import { motion } from "motion/react";
import type { PublicRoomState, RoundResult } from "@cronobeat/shared";
import { Avatar } from "./Avatar";
import { Countdown } from "./Countdown";
import { PlayersBar } from "./PlayersBar";
import { TableButton } from "./TableView";
import { Timeline } from "./Timeline";
import { Vinyl } from "./Vinyl";
import { RULES } from "@cronobeat/shared";
import { useGame } from "@/lib/GameProvider";
import { useReducedMotion } from "@/lib/clock";
import { recallGuess } from "@/lib/guessMemory";

function describe(r: RoundResult, isActive: boolean, classic: boolean): { text: string; tone: "good" | "bad" | "neutral" } {
  const bits: string[] = [];
  let tone: "good" | "bad" | "neutral" = "neutral";
  if (isActive || !classic) {
    if (r.wonCard) {
      bits.push("acertou e ficou com a carta");
      tone = "good";
    } else {
      bits.push("errou");
      tone = "bad";
    }
  } else if (r.wonCard) {
    bits.push("roubou a carta! 🕵️");
    tone = "good";
  } else {
    bits.push(r.correct ? "tinha acertado, mas já estava certo" : "desafiou e errou");
    tone = r.correct ? "neutral" : "bad";
  }
  if (r.earnedToken) bits.push("+1 ficha por saber a música 🎤");
  if (r.spentTokens > 0) bits.push(`gastou ${r.spentTokens} 🪙`);
  return { text: bits.join(" · "), tone };
}

function YearCounter({ year }: { year: number }) {
  const reduced = useReducedMotion();
  const [v, setV] = useState(reduced ? year : year - 24);
  useEffect(() => {
    if (reduced) {
      setV(year);
      return;
    }
    let raf = 0;
    const t0 = performance.now();
    const tick = (t: number) => {
      const p = Math.min(1, (t - t0) / 900);
      setV(Math.round(year - 24 * (1 - (1 - (1 - p) ** 3))));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [year, reduced]);
  return (
    <span className="reveal-year" aria-label={`Ano ${year}`}>
      {v}
    </span>
  );
}

export function RevealScreen({ state, meId }: { state: PublicRoomState; meId: string | null }) {
  const { conn, snapshot } = useGame();
  const reveal = state.reveal;
  const [reported, setReported] = useState(false);
  useEffect(() => setReported(false), [state.round]);
  if (!reveal) return null;

  const me = state.players.find((p) => p.id === meId);
  const classic = state.config.mode === "classic";
  const winners = reveal.results.filter((r) => r.wonCard).map((r) => state.players.find((p) => p.id === r.playerId)).filter((p) => !!p);
  const focus = classic ? (winners[0] ?? state.players.find((p) => p.id === state.activePlayerId)) : me;
  const focusWon = !!focus && reveal.results.some((r) => r.playerId === focus.id && r.wonCard);

  // Desafiantes e aposta do jogador da vez, agora públicos
  const badges: Record<number, React.ReactNode[]> = {};
  if (classic && focus && focus.id === state.activePlayerId) {
    // na linha do tempo do jogador da vez a carta pode ter entrado: só marcamos desafios quando ela não entrou
  }
  if (classic && !focusWon) {
    for (const c of state.challenges) {
      if (c.slot === undefined) continue;
      const p = state.players.find((x) => x.id === c.playerId);
      if (p) (badges[c.slot] ??= []).push(<Avatar key={c.playerId} avatar={p.avatar} name={p.nickname} size={22} />);
    }
  }

  const myResult = meId ? reveal.results.find((r) => r.playerId === meId) : undefined;
  const myTone = myResult ? describe(myResult, meId === state.activePlayerId, classic).tone : "neutral";
  const verdict =
    myTone === "good"
      ? { icon: "✓", label: myResult?.wonCard && classic && meId !== state.activePlayerId ? "Roubou!" : "Acertou!" }
      : myTone === "bad"
        ? { icon: "✗", label: "Errou" }
        : null;

  const iAmDj = me?.isDj === true;
  const { card } = reveal;
  const myGuess = recallGuess(state.round);
  const myResult = reveal.results.find((r) => r.playerId === meId);
  const guessWon = !!myResult?.earnedToken;

  return (
    <main className={`screen reveal${verdict ? ` reveal-${myTone}` : ""}`}>
      {verdict && <div className={`reveal-flash reveal-flash-${myTone}`} aria-hidden="true" />}
      <header className="reveal-head">
        <p className="eyebrow">Revelação · rodada {state.round}</p>
        <Countdown endsAt={state.phaseEndsAt} clockOffset={snapshot.clockOffset} total={RULES.revealSeconds} label="Próxima rodada em" />
      </header>

      {verdict && (
        <motion.div className={`verdict verdict-${myTone}`} role="status" initial={{ scale: 0.5, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: "spring", stiffness: 260, damping: 16 }}>
          <span className="verdict-icon" aria-hidden="true">{verdict.icon}</span>
          <span className="verdict-label">{verdict.label}</span>
        </motion.div>
      )}

      <motion.div className="reveal-card" initial={{ rotateY: 180, scale: 0.6, opacity: 0 }} animate={{ rotateY: 0, scale: 1, opacity: 1 }} transition={{ type: "spring", stiffness: 90, damping: 14 }}>
        <Vinyl seed={card.songId} size={168} spin>
          <span className="vinyl-year">{card.year}</span>
        </Vinyl>
      </motion.div>
      <YearCounter year={card.year} />
      <h1 className="reveal-title">{card.title}</h1>
      <p className="reveal-artist">{card.artist}</p>

      {myGuess && (
        <p className={`guess-result ${guessWon ? "guess-result-good" : "guess-result-bad"}`} role="status">
          {guessWon
            ? "🎤 Palpite certeiro! Você ganhou +1 ficha."
            : `🎤 Seu palpite (${[myGuess.artist, myGuess.title].filter(Boolean).join(" – ")}) não valeu ficha desta vez. Para valer, é preciso acertar artista e título.`}
        </p>
      )}

      <ul className="results" aria-label="Resultados da rodada">
        {reveal.results.map((r) => {
          const p = state.players.find((x) => x.id === r.playerId);
          if (!p) return null;
          const d = describe(r, p.id === state.activePlayerId, classic);
          return (
            <motion.li key={r.playerId} className={`result result-${d.tone}`} initial={{ x: -16, opacity: 0 }} animate={{ x: 0, opacity: 1 }} transition={{ delay: 0.5 }}>
              <Avatar avatar={p.avatar} name={p.nickname} size={32} />
              <span>
                <b>{p.id === meId ? "Você" : p.nickname}</b> {d.text}
              </span>
            </motion.li>
          );
        })}
        {classic && winners.length === 0 && <li className="result result-neutral">🗑 Ninguém levou: a carta foi descartada.</li>}
      </ul>

      {focus && (
        <section aria-label="Linha do tempo atualizada">
          <p className="timeline-owner">{focus.id === meId ? "Sua linha do tempo" : `Linha do tempo de ${focus.nickname}`}</p>
          <Timeline cards={focus.timeline} highlightSongId={focusWon ? card.songId : undefined} slotBadges={badges} pending={undefined} label={`Linha do tempo de ${focus.nickname}`} />
        </section>
      )}

      <div className="bar-row">
        <PlayersBar players={state.players} meId={meId} activeId={undefined} target={state.config.targetCards} />
        <TableButton state={state} meId={meId} />
      </div>

      <div className="sticky-actions">
        {iAmDj ? (
          <button className="btn btn-primary btn-lg" onClick={() => conn?.send("next", {})}>
            Próxima música ▶
          </button>
        ) : (
          <p className="muted center small" role="status">
            O DJ avança em instantes…
          </p>
        )}
        <button className="btn btn-link" disabled={reported} onClick={() => { conn?.send("reportYear", { songId: card.songId }); setReported(true); }}>
          {reported ? "Obrigado! Vamos conferir ✓" : "Esse ano está errado"}
        </button>
      </div>
    </main>
  );
}
