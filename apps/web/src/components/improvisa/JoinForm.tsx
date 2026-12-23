"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

/** Campo do código da sala (4 letras) que leva ao celular do jogador. */
export function JoinForm() {
  const router = useRouter();
  const [code, setCode] = useState("");

  const join = (e: FormEvent) => {
    e.preventDefault();
    const c = code.trim().toUpperCase();
    if (c) router.push(`/improvisa/p/${c}`);
  };

  return (
    <form className="imp-join" onSubmit={join}>
      <label className="sr-only" htmlFor="code">
        Código da sala
      </label>
      <input id="code" className="input imp-code" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="CÓDIGO" maxLength={4} autoCapitalize="characters" autoComplete="off" />
      <button className="imp-btn" type="submit" disabled={code.trim().length < 4}>
        Entrar
      </button>
    </form>
  );
}
