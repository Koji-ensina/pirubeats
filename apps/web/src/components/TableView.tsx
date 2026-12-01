"use client";

import { useEffect, useRef, useState } from "react";
import type { PublicRoomState } from "@cronobeat/shared";
import { Avatar } from "./Avatar";
import { Timeline } from "./Timeline";

interface Props {
  state: PublicRoomState;
  meId: string | null;
}

/** Botão "👀 Mesa" + painel em tela cheia com a linha do tempo de cada jogador. Só usa dados públicos. */
export function TableButton({ state, meId }: Props) {
  const [open, setOpen] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const openerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const d = dialogRef.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  const { mode, targetCards } = state.config;
  const simultaneous = mode !== "classic";
  const answered = new Set(state.answered ?? []);
  const roundOpen = state.phase === "turn" || state.phase === "challenge";

  function close() {
    setOpen(false);
    openerRef.current?.focus();
  }

  return (
    <>
      <button ref={openerRef} type="button" className="btn btn-ghost table-open" onClick={() => setOpen(true)} aria-haspopup="dialog">
        <span aria-hidden="true">👀</span> Mesa
      </button>
      <dialog
        ref={dialogRef}
        className="table-dialog"
        aria-labelledby="table-title"
        onCancel={(e) => {
          e.preventDefault();
          close();
        }}
        onClick={(e) => {
          if (e.target === dialogRef.current) close();
        }}
      >
        {open && (
          <div className="table-sheet">
            <header className="table-head">
              <h2 id="table-title">👀 Mesa</h2>
              <button type="button" className="btn btn-ghost" onClick={close} aria-label="Fechar a mesa">
                ✕ Fechar
              </button>
            </header>
            <ul className="table-list">
              {state.players.map((p) => {
                const isActive = !simultaneous && roundOpen && p.id === state.activePlayerId;
                const done = simultaneous && roundOpen && answered.has(p.id);
                return (
                  <li key={p.id} className={`table-player ${isActive ? "pb-active" : ""} ${p.connected ? "" : "pb-off"}`}>
                    <div className="table-who">
                      <Avatar avatar={p.avatar} name={p.nickname} size={40} />
                      <div className="table-info">
                        <strong>
                          {p.nickname}
                          {p.id === meId ? " (você)" : ""}
                        </strong>
                        <span className="table-stats">
                          <span aria-label={`${p.timeline.length} de ${targetCards} cartas`}>💿 {p.timeline.length}/{targetCards}</span>
                          <span aria-label={`${p.tokens} fichas`}>🪙 {p.tokens}</span>
                        </span>
                      </div>
                      <span className="table-tags">
                        {p.isDj && <span className="table-tag">🎧 DJ</span>}
                        {isActive && <span className="table-tag table-tag-hot">É a vez</span>}
                        {simultaneous && roundOpen && <span className={`table-tag ${done ? "table-tag-ok" : ""}`}>{done ? "✔ Respondeu" : "Pensando…"}</span>}
                        {!p.connected && <span className="table-tag">fora</span>}
                      </span>
                    </div>
                    {p.timeline.length > 0 ? (
                      <Timeline cards={p.timeline} label={`Linha do tempo de ${p.nickname}`} />
                    ) : (
                      <p className="muted small">Ainda sem cartas.</p>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </dialog>
    </>
  );
}
