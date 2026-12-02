"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { DndContext, DragOverlay, KeyboardSensor, PointerSensor, pointerWithin, rectIntersection, useDraggable, useSensor, useSensors, type CollisionDetection, type DragEndEvent } from "@dnd-kit/core";
import { motion } from "motion/react";
import { RULES, type PublicRoomState } from "@cronobeat/shared";
import { Avatar } from "./Avatar";
import { Countdown } from "./Countdown";
import { PlayersBar } from "./PlayersBar";
import { TableButton } from "./TableView";
import { Timeline } from "./Timeline";
import { Vinyl } from "./Vinyl";
import { modeName } from "./ConfigPanel";
import { useGame } from "@/lib/GameProvider";
import { useReducedMotion } from "@/lib/clock";
import { rememberGuess } from "@/lib/guessMemory";

const collision: CollisionDetection = (args) => {
  const within = pointerWithin(args);
  return within.length > 0 ? within : rectIntersection(args);
};

function MysteryCard({ draggable, hidden }: { draggable: boolean; hidden?: boolean }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: "card", disabled: !draggable });
  const reduced = useReducedMotion();
  return (
    <div className="mystery-wrap">
      <div
        ref={setNodeRef}
        className={`mystery ${draggable ? "mystery-drag" : ""} ${isDragging || hidden ? "mystery-ghost" : ""}`}
        {...(draggable ? listeners : {})}
        {...(draggable ? attributes : {})}
        role={draggable ? "button" : "img"}
        aria-label={draggable ? "Carta misteriosa. Arraste até um espaço da linha do tempo ou toque num espaço." : "Carta misteriosa"}
        tabIndex={draggable ? 0 : -1}
      >
        <motion.div animate={reduced ? undefined : { y: [0, -6, 0] }} transition={{ repeat: Infinity, duration: 2.6, ease: "easeInOut" }}>
          <Vinyl seed="mystery" mystery size={116} spin={!reduced} />
        </motion.div>
      </div>
      {draggable && <span className="mystery-hint">Arraste o disco ou toque num espaço</span>}
    </div>
  );
}

export function RoundScreen({ state, meId }: { state: PublicRoomState; meId: string | null }) {
  const { conn, snapshot } = useGame();
  const { config, phase, players } = state;
  const me = players.find((p) => p.id === meId);
  const active = players.find((p) => p.id === state.activePlayerId);
  const mode = config.mode;
  const isClassic = mode === "classic";
  const iAmActive = isClassic && active?.id === meId;
  const iAmDj = me?.isDj === true;
  const djBlocked = iAmDj && state.audioSource === "youtube";

  const [picked, setPicked] = useState<number | null>(null);
  const [sentLocal, setSent] = useState(false);
  // Nos modos simultâneos o servidor diz quem já respondeu (vale também depois de recarregar a página).
  const answered = state.answered ?? [];
  const sent = sentLocal || (meId !== null && answered.includes(meId));
  const waitingCount = `${answered.length} de ${players.filter((p) => p.connected).length}`;
  const [sentAt, setSentAt] = useState(0);
  const [artist, setArtist] = useState("");
  const [title, setTitle] = useState("");
  const [guessSent, setGuessSent] = useState(false);
  const [guessOpen, setGuessOpen] = useState(false);
  const artistRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  const roundKey = `${state.round}-${phase}`;
  useEffect(() => {
    setPicked(null);
    setSent(false);
  }, [roundKey]);
  useEffect(() => {
    setArtist("");
    setTitle("");
    setGuessSent(false);
    setGuessOpen(false);
  }, [state.round]);
  // erro do servidor depois de enviar: libera de novo
  useEffect(() => {
    if (sent && snapshot.lastError && snapshot.lastError.at > sentAt) setSent(false);
  }, [snapshot.lastError, sent, sentAt]);

  useEffect(() => {
    const off = conn?.on("guessAck", () => setGuessSent(true));
    return () => off?.();
  }, [conn]);

  const iChallenged = state.challenges.some((c) => c.playerId === meId);
  const canPlace = phase === "turn" && !sent && (iAmActive || mode === "together");
  const canChallenge = isClassic && phase === "challenge" && !iAmActive && !iChallenged && !sent && (me?.tokens ?? 0) >= RULES.challengeCost && !djBlocked && me?.connected !== false;
  const interactive = canPlace || canChallenge;

  const shown = isClassic ? (active ?? me) : me;
  const timelineCards = shown?.timeline ?? [];
  const total = phase === "challenge" ? config.challengeSeconds : config.turnSeconds;

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }), useSensor(KeyboardSensor));
  const onDragEnd = (e: DragEndEvent) => {
    setDragging(false);
    const slot = e.over?.data.current?.slot;
    if (typeof slot === "number") setPicked(slot);
  };

  const canGuess = !djBlocked && (mode !== "classic" || iAmActive) && (phase === "turn" || phase === "challenge") && !(mode === "beforeAfter" && false);
  const sendGuess = () => {
    if (!artist.trim() && !title.trim()) return;
    rememberGuess(state.round, artist.trim(), title.trim());
    conn?.send("guess", { artist: artist.trim() || undefined, title: title.trim() || undefined });
  };

  const confirm = () => {
    if (picked === null) return;
    if (canPlace && (artist.trim() || title.trim()) && !guessSent) sendGuess();
    setSentAt(Date.now());
    setSent(true);
    if (canChallenge) conn?.send("challenge", { slot: picked });
    else conn?.send("place", { slot: picked });
  };

  const answer = (a: "before" | "after") => {
    setSentAt(Date.now());
    setSent(true);
    conn?.send("answerBeforeAfter", { answer: a });
  };

  const status = useMemo(() => {
    if (state.paused) return "O DJ caiu. A rodada continua quando ele voltar.";
    if (mode === "beforeAfter") return sent ? `Resposta enviada! Já responderam ${waitingCount}.` : "A música é antes ou depois deste ano?";
    if (mode === "together") return sent ? `Posição enviada! Já responderam ${waitingCount}.` : "Todos juntos: coloque a música na sua linha do tempo.";
    if (phase === "challenge") {
      if (iAmActive) return "Você escolheu. Os outros podem desafiar…";
      if (canChallenge) return `${active?.nickname ?? "Alguém"} apostou neste espaço. Acha que errou? Escolha outro.`;
      if (iChallenged) return "Desafio enviado! Esperando a revelação…";
      return `Janela de desafios — aposta de ${active?.nickname ?? "?"}.`;
    }
    if (iAmActive) return sent ? "Posição enviada!" : "Sua vez! Onde essa música entra?";
    return `Vez de ${active?.nickname ?? "?"}`;
  }, [mode, phase, sent, iAmActive, active, canChallenge, iChallenged, state.paused, waitingCount]);

  const pendingBadge = active ? (
    <>
      <Avatar avatar={active.avatar} name={active.nickname} size={22} /> {active.nickname}
    </>
  ) : undefined;

  const showSkipBuy = isClassic && iAmActive && phase === "turn" && !sent;
  const showHost = state.audioSource === "youtube" && !iAmDj;

  return (
    <DndContext sensors={sensors} collisionDetection={collision} onDragStart={() => setDragging(true)} onDragEnd={onDragEnd} onDragCancel={() => setDragging(false)}>
      <main className="screen round">
        <header className="round-head">
          <div className="round-meta">
            <p className="eyebrow">
              Rodada {state.round} · {modeName(mode)}
            </p>
            <p className="status" role="status" aria-live="polite">
              {status}
            </p>
          </div>
          <Countdown endsAt={state.phaseEndsAt} clockOffset={snapshot.clockOffset} total={total} label={phase === "challenge" ? "Tempo para desafiar" : "Tempo para jogar"} />
        </header>

        <div className="bar-row">
          <PlayersBar players={players} meId={meId} activeId={state.activePlayerId} target={config.targetCards} />
          <TableButton state={state} meId={meId} />
        </div>

        {mode === "beforeAfter" ? (
          <section className="ba" aria-label="Antes ou depois">
            <p className="ba-label">Esta música saiu…</p>
            <p className="ba-year">{state.referenceYear}</p>
            <div className="ba-buttons">
              <button className="btn btn-ba btn-ba-before" disabled={sent} onClick={() => answer("before")}>
                <span aria-hidden="true">⏪</span> Antes de {state.referenceYear}
              </button>
              <button className="btn btn-ba btn-ba-after" disabled={sent} onClick={() => answer("after")}>
                Depois de {state.referenceYear} <span aria-hidden="true">⏩</span>
              </button>
            </div>
          </section>
        ) : (
          <MysteryCard draggable={interactive} hidden={dragging} />
        )}

        {state.paused && (
          <p className="muted small center" role="alert">
            ⏸️ Cronômetro parado: o som sai do celular do DJ.
          </p>
        )}
        {showHost && <p className="muted small center">🎧 O DJ está tocando a música no celular dele.</p>}

        {mode !== "beforeAfter" && (
          <Timeline
            cards={timelineCards}
            interactive={interactive}
            selected={interactive ? (picked ?? undefined) : undefined}
            pending={phase === "challenge" ? state.pendingSlot : undefined}
            pendingBadge={pendingBadge}
            disabledSlots={canChallenge && state.pendingSlot !== undefined ? [state.pendingSlot] : []}
            onPick={(s) => setPicked((cur) => (cur === s ? null : s))}
            label={shown && shown.id !== meId ? `Linha do tempo de ${shown.nickname}` : "Sua linha do tempo"}
          />
        )}
        {mode !== "beforeAfter" && shown && <p className="timeline-owner">{shown.id === meId ? "Sua linha do tempo" : `Linha do tempo de ${shown.nickname}`}</p>}

        {canGuess && (
          <section className={`guess ${guessSent ? "guess-sent" : ""}`} aria-labelledby="guess-title">
            {guessSent ? (
              <div className="guess-done" role="status">
                <p id="guess-title" className="guess-head">
                  ✓ Palpite enviado!
                </p>
                <p className="guess-help">
                  Você chutou {artist.trim() && <b>{artist.trim()}</b>}
                  {artist.trim() && title.trim() && " – "}
                  {title.trim() && <b>{title.trim()}</b>}. Na revelação a gente conta se valeu a ficha.
                </p>
              </div>
            ) : !guessOpen ? (
              <button
                type="button"
                className="guess-open"
                onClick={() => {
                  setGuessOpen(true);
                  setTimeout(() => artistRef.current?.focus(), 0);
                }}
                aria-expanded={false}
                aria-controls="guess-form"
              >
                <span className="guess-emoji" aria-hidden="true">🎤</span>
                <span className="guess-open-text">
                  <span id="guess-title" className="guess-head">Sabe a música? Chute e ganhe 1 ficha</span>
                  <span className="guess-help">Opcional: toque para digitar o artista e o título.</span>
                </span>
                <span className="guess-chevron" aria-hidden="true">▾</span>
              </button>
            ) : (
              <form
                id="guess-form"
                className="stack"
                onSubmit={(e) => {
                  e.preventDefault();
                  sendGuess();
                }}
              >
                <p id="guess-title" className="guess-head">🎤 Sabe a música? Chute e ganhe 1 ficha</p>
                <p className="guess-help">É opcional: se não souber, é só seguir jogando, você não perde nada. Acertando artista e título, ganha 1 ficha na revelação.</p>
                <label className="guess-label" htmlFor="guess-artist">Artista</label>
                <input id="guess-artist" ref={artistRef} className="input" value={artist} onChange={(e) => setArtist(e.target.value)} placeholder="Ex.: Legião Urbana" autoComplete="off" autoCorrect="off" enterKeyHint="next" />
                <label className="guess-label" htmlFor="guess-song">Título da música</label>
                <input id="guess-song" className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Ex.: Pais e Filhos" autoComplete="off" autoCorrect="off" enterKeyHint="send" />
                <div className="row">
                  <button className="btn btn-ghost" type="button" onClick={() => setGuessOpen(false)}>
                    Fechar
                  </button>
                  <button className="btn btn-primary grow" type="submit" disabled={!artist.trim() && !title.trim()}>
                    Enviar palpite
                  </button>
                </div>
              </form>
            )}
          </section>
        )}

        <div className="sticky-actions">
          {interactive && (
            <button className={`btn btn-lg ${canChallenge ? "btn-challenge" : "btn-primary"}`} disabled={picked === null} onClick={confirm}>
              {picked === null ? "Escolha um espaço" : canChallenge ? `Desafiar (−${RULES.challengeCost} 🪙)` : "Confirmar posição"}
            </button>
          )}
          {showSkipBuy && (
            <div className="row">
              <button className="btn btn-ghost grow" disabled={(me?.tokens ?? 0) < RULES.skipCost} onClick={() => conn?.send("skip", {})}>
                Pular (−{RULES.skipCost} 🪙)
              </button>
              <button className="btn btn-ghost grow" disabled={(me?.tokens ?? 0) < RULES.buyCost} onClick={() => conn?.send("buy", {})}>
                Comprar (−{RULES.buyCost} 🪙)
              </button>
            </div>
          )}
        </div>
      </main>
      <DragOverlay dropAnimation={null}>{dragging ? <Vinyl seed="mystery" mystery size={96} /> : null}</DragOverlay>
    </DndContext>
  );
}
