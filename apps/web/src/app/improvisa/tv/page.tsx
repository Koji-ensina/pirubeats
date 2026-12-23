"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { missingPlayers } from "@cronobeat/improvisa";
import { Avatar } from "@/components/Avatar";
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

  const missing = missingPlayers(state);
  const host = joinUrl.replace(/^https?:\/\//, "").replace(/\/p\/[A-Z]+$/, "/entrar");

  return (
    <main className="tv">
      {snap.status === "reconnecting" && <div className="tv-warn">Reconectando ao servidor…</div>}
      <section className="tv-left" aria-label="Como entrar">
        <h1 className="imp-logo">
          Impro<span>visa</span>
        </h1>
        <div className="tv-qr">{joinUrl && <QRCodeSVG value={joinUrl} size={512} level="M" marginSize={0} />}</div>
        <div className="tv-code" aria-label={`Código da sala: ${state.code.split("").join(" ")}`}>
          {state.code}
        </div>
        <p className="tv-url">
          Leia o QR code ou abra <b>{host}</b> no celular e digite o código.
        </p>
      </section>

      <section className="tv-right" aria-live="polite">
        <h2 className="tv-title">📱 Peguem o celular e entrem na sala!</h2>
        <p className="tv-sub">Quem vai jogar aparece aqui. Daqui a pouco a TV mostra tudo e vocês controlam pelo celular.</p>

        {state.players.length === 0 ? (
          <div className="tv-empty">Esperando o primeiro jogador entrar…</div>
        ) : (
          <ul className="tv-people">
            {state.players.map((p) => (
              <li key={p.id} className={`tv-person${p.connected ? "" : " tv-person-off"}`}>
                <Avatar avatar={p.avatar} name={p.nickname} size={96} />
                <span className="tv-pname">{p.nickname}</span>
              </li>
            ))}
          </ul>
        )}

        {missing > 0 ? (
          <p className="tv-status">
            ⏳ {missing === 1 ? "Falta 1 pessoa" : `Faltam ${missing} pessoas`} (mínimo {state.minPlayers}, até {state.maxPlayers})
          </p>
        ) : (
          <p className="tv-status tv-status-ready">✅ Já dá para jogar! Próximo passo: votação do gênero (em construção)</p>
        )}
      </section>
    </main>
  );
}
