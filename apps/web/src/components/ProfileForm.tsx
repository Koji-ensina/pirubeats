"use client";

import { useEffect, useState, type FormEvent } from "react";
import { AVATARS, loadProfile, saveProfile, type Profile } from "@/lib/identity";

interface Props {
  title: string;
  submitLabel: string;
  busy: boolean;
  error: string | null;
  onSubmit(p: Profile): void;
  note?: string;
  /** Mais um perfil no mesmo celular: não preenche nem grava o perfil do dono do aparelho. */
  extra?: boolean;
}

/** Apelido + avatar. Sem cadastro: só fica guardado neste aparelho. */
export function ProfileForm({ title, submitLabel, busy, error, onSubmit, note, extra = false }: Props) {
  const [nickname, setNickname] = useState("");
  const [avatar, setAvatar] = useState(AVATARS[0] as string);

  useEffect(() => {
    const p = extra ? null : loadProfile();
    if (p) {
      setNickname(p.nickname);
      setAvatar(p.avatar);
    } else {
      setAvatar(AVATARS[Math.floor(Math.random() * AVATARS.length)] as string);
    }
  }, [extra]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const n = nickname.trim();
    if (!n) return;
    const profile = { nickname: n.slice(0, 14), avatar };
    if (!extra) saveProfile(profile);
    onSubmit(profile);
  };

  return (
    <form className="stack" onSubmit={submit}>
      <h1 className="h1">{title}</h1>
      {note && <p className="muted">{note}</p>}
      <label className="field">
        <span className="field-label">Seu apelido</span>
        <input
          className="input"
          value={nickname}
          onChange={(e) => setNickname(e.target.value)}
          maxLength={14}
          placeholder="Como te chamam?"
          autoComplete="nickname"
          autoCapitalize="words"
          required
        />
      </label>
      <fieldset className="field">
        <legend className="field-label">Seu avatar (role para ver mais)</legend>
        <div className="avatar-grid" role="radiogroup" aria-label="Avatar">
          {AVATARS.map((a) => (
            <button
              key={a}
              type="button"
              role="radio"
              aria-checked={avatar === a}
              aria-label={`Avatar ${a}`}
              className={`avatar-pick ${avatar === a ? "avatar-pick-on" : ""}`}
              onClick={() => setAvatar(a)}
            >
              {a}
            </button>
          ))}
        </div>
      </fieldset>
      {error && (
        <p className="alert" role="alert">
          {error}
        </p>
      )}
      <button className="btn btn-primary btn-lg" type="submit" disabled={busy || !nickname.trim()}>
        {busy ? "Conectando…" : submitLabel}
      </button>
    </form>
  );
}
