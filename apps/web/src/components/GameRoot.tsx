"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { DjPanel } from "./DjPanel";
import { EndScreen } from "./EndScreen";
import { Lobby } from "./Lobby";
import { LocalPlayersBar } from "./LocalPlayersBar";
import { ProfileForm } from "./ProfileForm";
import { RevealScreen } from "./RevealScreen";
import { RoundScreen } from "./RoundScreen";
import { useGame } from "@/lib/GameProvider";

function ErrorToast() {
  const { snapshot } = useGame();
  const err = snapshot.lastError;
  const [visibleAt, setVisibleAt] = useState(0);
  useEffect(() => {
    if (!err) return;
    setVisibleAt(err.at);
    const t = setTimeout(() => setVisibleAt(0), 4000);
    return () => clearTimeout(t);
  }, [err]);
  if (!err || visibleAt !== err.at) return null;
  return (
    <div className="toast" role="alert">
      {err.message}
    </div>
  );
}

export function GameRoot({ code }: { code: string }) {
  const { conn, snapshot, resume, join, busy, error, leave, djConn, localIds } = useGame();
  const [tried, setTried] = useState(false);
  const [played, setPlayed] = useState(false);
  const phase = snapshot.state?.phase;
  useEffect(() => {
    if (phase && phase !== "lobby") setPlayed(true);
  }, [phase]);

  useEffect(() => {
    if (conn) return;
    let alive = true;
    void resume(code).finally(() => alive && setTried(true));
    return () => {
      alive = false;
    };
  }, [conn, code, resume]);

  const { state, playerId } = snapshot;
  const inRoom = conn !== null && (!state || state.code.toUpperCase() === code.toUpperCase());

  if (!inRoom) {
    if (conn && !tried) return null;
    if (!conn && !tried) return <main className="screen"><p className="muted center" role="status">Procurando a sala…</p></main>;
    return (
      <main className="screen">
        <Link href="/" className="back" onClick={() => conn && leave()}>
          ← Início
        </Link>
        <p className="eyebrow">Sala {code.toUpperCase()}</p>
        <ProfileForm
          title="Entrar na festa"
          submitLabel="Entrar"
          busy={busy}
          error={error}
          note="Escolha um apelido e um avatar. Não precisa de cadastro."
          onSubmit={(p) => {
            if (conn) leave();
            void join(code, { nickname: p.nickname, avatar: p.avatar });
          }}
        />
      </main>
    );
  }

  if (snapshot.status === "closed" && !state) {
    return (
      <main className="screen stack">
        <h1 className="h1">Conexão perdida</h1>
        <p className="muted">Não consegui falar com o servidor.</p>
        <Link className="btn btn-primary" href="/" onClick={leave}>
          Voltar ao início
        </Link>
      </main>
    );
  }
  if (!state) {
    return (
      <main className="screen">
        <p className="muted center" role="status">
          Conectando…
        </p>
      </main>
    );
  }

  const me = state.players.find((p) => p.id === playerId);
  const inGame = state.phase === "turn" || state.phase === "challenge" || state.phase === "reveal";

  let screen;
  switch (state.phase) {
    case "lobby":
      screen = <Lobby state={state} meId={playerId} startOnWait={played} />;
      break;
    case "turn":
    case "challenge":
      screen = <RoundScreen state={state} meId={playerId} />;
      break;
    case "reveal":
      screen = <RevealScreen state={state} meId={playerId} />;
      break;
    default:
      screen = <EndScreen state={state} meId={playerId} />;
  }

  return (
    <div className="game">
      {snapshot.status === "reconnecting" && (
        <div className="banner" role="status">
          Reconectando…
        </div>
      )}
      <ErrorToast />
      {localIds.length > 1 && <LocalPlayersBar state={state} />}
      {djConn !== null && inGame && (
        <div className="dj-wrap">
          <DjPanel active />
        </div>
      )}
      <div key={playerId ?? "x"}>{screen}</div>
    </div>
  );
}
