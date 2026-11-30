"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ProfileForm } from "@/components/ProfileForm";
import { useGame } from "@/lib/GameProvider";

export default function CreatePage() {
  const router = useRouter();
  const { create, busy, error } = useGame();
  return (
    <main className="screen">
      <Link href="/" className="back">
        ← Início
      </Link>
      <ProfileForm
        title="Criar sala"
        submitLabel="Criar sala"
        busy={busy}
        error={error}
        note="Você vira o DJ: o som da partida sai do seu celular. Ligue-o na caixa de som."
        onSubmit={async (p) => {
          const code = await create({ nickname: p.nickname, avatar: p.avatar });
          if (code) router.replace(`/s/${code}`);
        }}
      />
    </main>
  );
}
