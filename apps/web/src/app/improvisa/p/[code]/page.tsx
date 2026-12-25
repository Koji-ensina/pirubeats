"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { PhoneEnded, PhoneRating, PhoneGenreVote, PhoneIntro, PhoneLobby, PhonePresenting, PhoneRoulette, PhoneWriting } from "@/components/improvisa/PhoneViews";
import { ProfileForm } from "@/components/ProfileForm";
import { ImprovisaConnection, friendlyError, loadSeat, roomExists, useConnection } from "@/lib/improvisa/connection";

/** Aviso curto (some sozinho) com o último erro do servidor. */
function ErrorToast({ error }: { error: { message: string; at: number } | null }) {
  const [shown, setShown] = useState<string | null>(null);
  useEffect(() => {
    if (!error) return;
    setShown(error.message);
    const id = setTimeout(() => setShown(null), 3500);
    return () => clearTimeout(id);
  }, [error]);
  return shown ? (
    <div className="toast" role="alert">
      {shown}
    </div>
  ) : null;
}

type Step = "checking" | "profile" | "playing" | "notfound" | "offline";

/** Celular do jogador: confere a sala, pede apelido e avatar e mostra o lobby. */
export default function PlayerPage() {
  const params = useParams<{ code: string }>();
  const router = useRouter();
  const code = String(params.code ?? "").toUpperCase();
  const [step, setStep] = useState<Step>("checking");
  const [conn, setConn] = useState<ImprovisaConnection | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const snap = useConnection(conn);

  useEffect(() => {
    let dead = false;
    let current: ImprovisaConnection | null = null;
    setStep("checking");
    const timer = setTimeout(async () => {
      const exists = await roomExists(code);
      if (dead) return;
      if (exists === false) return setStep("notfound");
      if (exists === "unreachable") return setStep("offline");
      const saved = loadSeat(code);
      if (saved) {
        current = await ImprovisaConnection.resumePlayer(saved);
        if (dead) return;
        if (current) {
          setConn(current);
          return setStep("playing");
        }
      }
      setStep("profile");
    }, 0);
    return () => {
      dead = true;
      clearTimeout(timer);
    };
  }, [code, attempt]);

  const enter = async (profile: { nickname: string; avatar: string }) => {
    setBusy(true);
    setError(null);
    try {
      const c = await ImprovisaConnection.joinPlayer(code, profile);
      setConn(c);
      setStep("playing");
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  };

  const leave = () => {
    conn?.leave();
    router.push("/improvisa/jogar/role");
  };

  if (step === "checking") {
    return (
      <main className="imp-wrap imp-narrow">
        <p className="imp-tag">Procurando a sala {code}…</p>
      </main>
    );
  }

  if (step === "notfound" || step === "offline") {
    return (
      <main className="imp-wrap imp-narrow">
        <h1 className="imp-logo">Ops 😕</h1>
        <p className="alert">{step === "notfound" ? `Não achei a sala ${code}. Confira o código na TV.` : friendlyError("")}</p>
        {step === "offline" && (
          <button className="imp-btn" onClick={() => setAttempt((n) => n + 1)}>
            Tentar de novo
          </button>
        )}
        <Link href="/improvisa/jogar/role" className="imp-btn">
          Digitar outro código
        </Link>
      </main>
    );
  }

  if (step === "profile") {
    return (
      <main className="imp-wrap imp-narrow">
        <Link href="/improvisa/jogar/role" className="imp-back">
          ← Voltar
        </Link>
        <ProfileForm title={`Entrar na sala ${code}`} submitLabel="Entrar" busy={busy} error={error} onSubmit={enter} />
      </main>
    );
  }

  const state = snap.state;
  const me = state?.players.find((p) => p.id === snap.playerId);
  const view = state && conn ? { conn, state, me, clockOffset: snap.clockOffset } : null;

  if (snap.status === "closed") {
    return (
      <main className="imp-wrap imp-narrow">
        <h1 className="imp-logo">A sala fechou</h1>
        <p className="imp-tag">A conexão com a sala acabou. Entre de novo pelo código da TV.</p>
        <Link href="/improvisa/jogar/role" className="imp-btn">
          Entrar de novo
        </Link>
      </main>
    );
  }

  return (
    <main className="imp-wrap imp-narrow">
      {snap.status === "reconnecting" && <p className="imp-banner">Reconectando…</p>}
      <ErrorToast error={snap.lastError} />
      <div className="imp-phone-top">
        <span className="imp-room-chip">{code}</span>
        <button className="imp-btn" style={{ minHeight: 40, padding: "4px 14px", fontSize: "0.9rem", boxShadow: "0 3px 0 var(--imp-ink)" }} onClick={leave}>
          Sair
        </button>
      </div>

      {!state || !view ? (
        <p className="imp-tag">Entrando na sala…</p>
      ) : (
        <>
          {!state.tvConnected && <p className="imp-banner">A TV está desconectada. Quando voltar, a sala continua.</p>}
          {state.phase === "lobby" && <PhoneLobby {...view} />}
          {state.phase === "genreVote" && <PhoneGenreVote {...view} />}
          {state.phase === "roulette" && <PhoneRoulette {...view} />}
          {state.phase === "writing" && <PhoneWriting {...view} task={snap.task} />}
          {state.phase === "intro" && <PhoneIntro {...view} />}
          {state.phase === "presenting" && <PhonePresenting {...view} />}
          {state.phase === "rating" && <PhoneRating {...view} />}
          {state.phase === "ended" && <PhoneEnded {...view} />}
        </>
      )}
    </main>
  );
}
