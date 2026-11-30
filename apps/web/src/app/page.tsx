"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { HowToPlay } from "@/components/HowToPlay";
import { Vinyl } from "@/components/Vinyl";
import { isMockEnabled, serverHttpUrl } from "@/lib/connection";

export default function Home() {
  const router = useRouter();
  const [code, setCode] = useState("");

  // No plano gratuito do Render o servidor dorme depois de 15 min parado e leva ~1 min para acordar.
  // Cutucamos /health assim que alguém abre o site, para ele já estar de pé na hora de criar a sala.
  useEffect(() => {
    if (isMockEnabled()) return;
    fetch(`${serverHttpUrl()}/health`, { cache: "no-store" }).catch(() => {});
  }, []);

  const join = (e: FormEvent) => {
    e.preventDefault();
    const c = code.trim().toUpperCase();
    if (c) router.push(`/s/${c}`);
  };

  return (
    <main className="screen stack-lg home">
      <header className="hero">
        <div className="hero-disc" aria-hidden="true">
          <Vinyl seed="cronobeat" size={132} spin mystery />
        </div>
        <h1 className="logo">
          Crono<span>beat</span>
        </h1>
        <p className="tagline">Ouça. Chute o ano. Monte sua linha do tempo.</p>
      </header>

      <Link href="/criar" className="btn btn-primary btn-lg">
        Criar sala
      </Link>

      <form className="join-row" onSubmit={join}>
        <label className="sr-only" htmlFor="code">
          Código da sala
        </label>
        <input id="code" className="input code-input" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="CÓDIGO" maxLength={8} autoCapitalize="characters" autoComplete="off" />
        <button className="btn btn-ghost" type="submit" disabled={!code.trim()}>
          Entrar
        </button>
      </form>

      <HowToPlay />
    </main>
  );
}
