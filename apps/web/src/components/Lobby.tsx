"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { QRCodeSVG } from "qrcode.react";
import { RULES, type PublicRoomState, type RoomConfig } from "@cronobeat/shared";
import { Avatar } from "./Avatar";
import { ProfileForm } from "./ProfileForm";
import { ConfigPanel, modeName } from "./ConfigPanel";
import { unlockAudio } from "@/lib/audio";
import { useGame } from "@/lib/GameProvider";

export function Lobby({ state, meId, startOnWait = false }: { state: PublicRoomState; meId: string | null; startOnWait?: boolean }) {
  const { conn, localIds, addLocal, removeLocal, switchTo, busy, error } = useGame();
  const [adding, setAdding] = useState(false);
  const router = useRouter();
  const me = state.players.find((p) => p.id === meId);
  const isDj = me?.isDj === true;
  const [step, setStep] = useState<"config" | "wait">(startOnWait || state.players.length > 1 ? "wait" : "config");
  const [passing, setPassing] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const link = typeof window === "undefined" ? "" : `${window.location.origin}/s/${state.code}`;
  const enough = state.players.length >= RULES.minPlayers;

  const configure = (c: Partial<RoomConfig>) => conn?.send("configure", c);
  const start = () => {
    unlockAudio(); // o toque de começar libera o som neste celular
    conn?.send("start", {});
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* sem permissão para copiar */
    }
  };
  const share = async () => {
    if (navigator.share) {
      try {
        await navigator.share({ title: "Cronobeat", text: `Entra na minha sala do Cronobeat: ${state.code}`, url: link });
        return;
      } catch {
        /* cancelado */
      }
    }
    void copy();
  };

  const canAddLocal = conn?.kind === "colyseus" && state.players.length < RULES.maxPlayers;

  if (adding) {
    return (
      <main className="screen">
        <button className="back" onClick={() => setAdding(false)}>
          ← Voltar
        </button>
        <ProfileForm
          extra
          title="Mais um jogador neste celular"
          submitLabel="Entrar na sala"
          busy={busy}
          error={error}
          note="Esse jogador vai usar este mesmo celular. Na hora de jogar, é só tocar no nome dele."
          onSubmit={async (p) => {
            if (await addLocal({ nickname: p.nickname, avatar: p.avatar })) setAdding(false);
          }}
        />
      </main>
    );
  }

  if (isDj && step === "config") {
    return (
      <main className="screen stack-lg">
        <header>
          <p className="eyebrow">Sala {state.code}</p>
          <h1 className="h1">Configurar a partida</h1>
        </header>
        <ConfigPanel state={state} onChange={configure} onImport={() => router.push(`/importar?sala=${state.code}`)} />
        <div className="sticky-actions">
          <button className="btn btn-primary btn-lg" onClick={() => setStep("wait")}>
            Pronto, chamar o pessoal
          </button>
        </div>
      </main>
    );
  }

  const cfg = state.config;
  return (
    <main className="screen stack-lg">
      <header>
        <p className="eyebrow">{isDj ? "Você é o DJ" : "Sala de espera"}</p>
        <h1 className="h1">Entrem na sala</h1>
      </header>

      <section className="card-panel qr-panel" aria-label="Convite">
        <div className="qr-box">
          {link ? <QRCodeSVG value={link} size={208} bgColor="#ffffff" fgColor="#0a0818" level="M" marginSize={2} title={`QR code para entrar na sala ${state.code}`} /> : null}
        </div>
        <p className="muted small">Aponte a câmera do celular ou use o código</p>
        <p className="room-code" aria-label={`Código da sala ${state.code.split("").join(" ")}`}>
          {state.code}
        </p>
        <div className="row">
          <button className="btn btn-ghost" onClick={() => void copy()}>
            {copied ? "Copiado ✓" : "Copiar link"}
          </button>
          <button className="btn btn-ghost" onClick={() => void share()}>
            Compartilhar
          </button>
        </div>
      </section>

      <section aria-label="Jogadores">
        <h2 className="h2">
          Jogadores <span className="muted">({state.players.length}/{RULES.maxPlayers})</span>
        </h2>
        <ul className="lobby-players">
          {state.players.map((p) => (
            <li key={p.id} className="lobby-player">
              <Avatar avatar={p.avatar} name={p.nickname} size={40} />
              <span className="lp-name">
                {p.nickname}
                {p.id === meId ? " (você)" : ""}
              </span>
              {p.isDj && <span className="chip chip-dj">DJ</span>}
              {localIds.length > 1 && localIds.includes(p.id) && p.id !== meId && (
                <>
                  <button className="btn btn-link" onClick={() => switchTo(p.id)}>
                    Usar
                  </button>
                  <button className="btn btn-link" onClick={() => removeLocal(p.id)} aria-label={`Tirar ${p.nickname} deste celular`}>
                    Tirar
                  </button>
                </>
              )}
              {isDj && !p.isDj && p.connected && (
                passing === p.id ? (
                  <span className="row lp-pass">
                    <button
                      className="btn btn-primary"
                      onClick={() => {
                        conn?.send("passDj", { to: p.id });
                        setPassing(null);
                      }}
                    >
                      Passar o DJ
                    </button>
                    <button className="btn btn-link" onClick={() => setPassing(null)}>
                      Cancelar
                    </button>
                  </span>
                ) : (
                  <button className="btn btn-link lp-pass" onClick={() => setPassing(p.id)}>
                    Passar o DJ
                  </button>
                )
              )}
            </li>
          ))}
        </ul>
        {isDj && state.players.length > 1 && <p className="muted small">O som da partida sai do seu celular. Para passar o posto, toque em &quot;Passar o DJ&quot; ao lado de um jogador.</p>}
      </section>

      {conn?.kind === "colyseus" && (
        <section className="local-lobby" aria-label="Dividir o celular">
          <button className="btn btn-ghost" onClick={() => setAdding(true)} disabled={!canAddLocal}>
            ➕ Adicionar jogador neste celular
          </button>
          <p className="muted small center">
            {canAddLocal ? "Sem celular para todo mundo? Dá para dividir este aparelho." : `A sala já está cheia (${RULES.maxPlayers} jogadores).`}
          </p>
          {localIds.length > 1 && !isDj && state.players.some((p) => p.isDj && localIds.includes(p.id)) && (
            <p className="muted small center">O DJ está neste celular: toque no nome dele em &quot;Quem está jogando&quot; para começar a partida.</p>
          )}
        </section>
      )}

      <section className="card-panel summary" aria-label="Resumo da partida">
        <span>🎮 {modeName(cfg.mode)}</span>
        <span>💿 {cfg.targetCards} cartas</span>
        <span>⏱ {cfg.turnSeconds} s</span>
        <span>🪙 {cfg.startingTokens} fichas</span>
        {isDj && (
          <button className="btn btn-link" onClick={() => setStep("config")}>
            Ajustar
          </button>
        )}
      </section>

      <div className="sticky-actions">
        {isDj ? (
          <>
            <button className="btn btn-primary btn-lg" onClick={start} disabled={!enough}>
              Começar a partida
            </button>
            {!enough && <p className="muted small center">Precisa de pelo menos {RULES.minPlayers} jogadores.</p>}
          </>
        ) : (
          <p className="waiting center" role="status">
            Esperando o DJ começar…
          </p>
        )}
      </div>
    </main>
  );
}
