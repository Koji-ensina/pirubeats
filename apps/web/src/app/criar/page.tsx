"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { ProfileForm } from "@/components/ProfileForm";
import { useGame } from "@/lib/GameProvider";

export default function CreatePage() {
  const router = useRouter();
  const { create, busy, error } = useGame();
  const [understood, setUnderstood] = useState(false);

  if (!understood) {
    return (
      <main className="screen stack-lg">
        <Link href="/" className="back">
          ← Início
        </Link>
        <header>
          <p className="eyebrow">Antes de criar a sala</p>
          <h1 className="h1">Você vai ser o DJ 🎧</h1>
        </header>
        <p>
          Atenção: quem cria a sala vira o DJ, e é do celular dele que sai o som da partida.
        </p>
        <p>
          Conecte este celular numa caixa de som, ou peça para quem está com a caixa conectada criar a sala. Dá para passar o DJ
          para outra pessoa depois, quando todo mundo já estiver na sala de espera.
        </p>
        <div className="sticky-actions">
          <button className="btn btn-primary btn-lg" onClick={() => setUnderstood(true)}>
            Entendi, continuar
          </button>
        </div>
      </main>
    );
  }

  return (
    <main className="screen">
      <button className="back" onClick={() => setUnderstood(false)}>
        ← Voltar
      </button>
      <ProfileForm
        title="Criar sala"
        submitLabel="Criar sala"
        busy={busy}
        error={error}
        note="Você será o DJ desta sala."
        onSubmit={async (p) => {
          const code = await create({ nickname: p.nickname, avatar: p.avatar });
          if (code) router.replace(`/s/${code}`);
        }}
      />
    </main>
  );
}
