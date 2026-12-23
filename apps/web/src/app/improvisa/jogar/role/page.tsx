"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { JoinForm } from "@/components/improvisa/JoinForm";
import { wakeServer } from "@/lib/improvisa/connection";

export default function RoleStart() {
  const [origin, setOrigin] = useState("");

  useEffect(() => {
    setOrigin(window.location.origin.replace(/^https?:\/\//, ""));
    wakeServer();
  }, []);

  return (
    <main className="imp-wrap imp-narrow">
      <Link href="/improvisa/jogar" className="imp-back">
        ← Modos
      </Link>
      <header className="imp-hero">
        <h1 className="imp-logo">No rolê 🎉</h1>
        <p className="imp-tag">Uma tela grande para a apresentação e um celular para cada pessoa.</p>
      </header>

      <section className="imp-card" aria-labelledby="tv-h">
        <h2 id="tv-h">📺 Eu estou na TV</h2>
        <p>Abra o site na TV (ou num notebook ligado nela) e crie a sala. Ela mostra um QR code para os outros entrarem.</p>
        <Link href="/improvisa/tv" className="imp-btn">
          Criar sala na TV
        </Link>
        {origin && (
          <p className="imp-hint">
            Dica: no navegador da TV, digite <b>{origin}/improvisa/tv</b> e a sala já abre sozinha.
          </p>
        )}
      </section>

      <section className="imp-card" aria-labelledby="cel-h">
        <h2 id="cel-h">📱 Eu estou no celular</h2>
        <p>Leia o QR code da TV com a câmera ou digite o código da sala.</p>
        <JoinForm />
      </section>
    </main>
  );
}
