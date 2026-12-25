"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { TvEnded, TvRating, TvGenreVote, TvIntro, TvLobby, TvPresenting, TvRoulette, TvWriting } from "@/components/improvisa/TvViews";
import { ImprovisaConnection, friendlyError, loadSeat, useConnection } from "@/lib/improvisa/connection";

/** Telão: cria a sala, mostra o QR code e quem já entrou. Também é a rota curta para digitar na TV. */
export default function TvPage() {
  const [conn, setConn] = useState<ImprovisaConnection | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [joinUrl, setJoinUrl] = useState("");
  const snap = useConnection(conn);

  useEffect(() => {
    let dead = false;
    let current: ImprovisaConnection | null = null;
    setError(null);
    // O adiamento evita criar duas salas quando o React (modo dev) monta, desmonta e monta de novo.
    const timer = setTimeout(async () => {
      try {
        const saved = loadSeat("tv");
        current = saved ? await ImprovisaConnection.resumeTv(saved) : null;
        if (!current) current = await ImprovisaConnection.createTv();
        if (dead) {
          current.leave();
          return;
        }
        setConn(current);
      } catch (err) {
        if (!dead) setError(friendlyError(err));
      }
    }, 0);
    return () => {
      dead = true;
      clearTimeout(timer);
      // Só sai de vez se o React desmontou a página; recarregar deixa o lugar guardado (a TV volta pela mesma sala).
    };
  }, [attempt]);

  const state = snap.state;

  useEffect(() => {
    if (state) setJoinUrl(`${window.location.origin}/improvisa/p/${state.code}`);
  }, [state?.code]); // eslint-disable-line react-hooks/exhaustive-deps

  if (error) {
    return (
      <main className="tv-center">
        <div className="imp-card" style={{ maxWidth: 560 }}>
          <h1 className="imp-logo" style={{ fontSize: "2rem" }}>
            Ops 😕
          </h1>
          <p className="alert">{error}</p>
          <button className="imp-btn" onClick={() => setAttempt((n) => n + 1)}>
            Tentar de novo
          </button>
          <Link href="/improvisa/jogar/role" className="imp-back">
            ← Voltar
          </Link>
        </div>
      </main>
    );
  }

  if (!state) {
    return (
      <main className="tv-center">
        <div>
          <h1 className="imp-logo">Criando a sala…</h1>
          <p className="imp-tag" style={{ margin: "12px auto 0" }}>
            Na primeira vez o servidor pode levar até 1 minuto para acordar.
          </p>
        </div>
      </main>
    );
  }

  const view = { state, clockOffset: snap.clockOffset };
  return (
    <>
      {snap.status === "reconnecting" && <div className="tv-warn">Reconectando ao servidor…</div>}
      {state.phase === "lobby" && <TvLobby state={state} joinUrl={joinUrl} />}
      {state.phase === "genreVote" && <TvGenreVote {...view} />}
      {state.phase === "roulette" && <TvRoulette {...view} />}
      {state.phase === "writing" && <TvWriting {...view} />}
      {state.phase === "intro" && <TvIntro {...view} />}
      {state.phase === "presenting" && <TvPresenting {...view} />}
      {state.phase === "rating" && <TvRating {...view} />}
      {state.phase === "ended" && <TvEnded {...view} />}
    </>
  );
}
