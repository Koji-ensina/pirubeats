"use client";

import { useState, type FormEvent } from "react";
import { SLIDE_LIMITS, missingPlayers, type PublicPlayer, type PublicRoomState, type WritingTask } from "@cronobeat/improvisa";
import { Avatar } from "@/components/Avatar";
import type { ImprovisaConnection } from "@/lib/improvisa/connection";
import { useCountdown } from "@/lib/improvisa/useCountdown";

interface Props {
  conn: ImprovisaConnection;
  state: PublicRoomState;
  me: PublicPlayer | undefined;
  clockOffset: number;
}

const who = (state: PublicRoomState, id: string): PublicPlayer | undefined => state.players.find((p) => p.id === id);

function LookAtTv({ children }: { children: React.ReactNode }) {
  return (
    <div className="imp-look-tv">
      <span className="big" aria-hidden="true">
        📺
      </span>
      {children}
    </div>
  );
}

function Timer({ endsAt, clockOffset }: { endsAt: number | null; clockOffset: number }) {
  const left = useCountdown(endsAt, clockOffset);
  if (left === null) return null;
  return <span className={`imp-timer${left <= 5 ? " imp-timer-low" : ""}`}>⏱ {left}s</span>;
}

export function PhoneLobby({ conn, state, me }: Props) {
  const isReady = !!me && state.ready.includes(me.id);
  const missing = missingPlayers(state);
  return (
    <>
      <LookAtTv>
        <b>{me ? `${me.nickname}, você está dentro!` : "Você está dentro!"}</b>
        <br />
        Quando todos apertarem “Estou pronto”, o jogo começa.
      </LookAtTv>
      <button className={`imp-btn imp-btn-big${isReady ? " imp-btn-on" : ""}`} onClick={() => conn.send("ready", { ready: !isReady })}>
        {isReady ? "✅ Pronto! (toque para desfazer)" : "👍 Estou pronto"}
      </button>
      <p className="imp-hint" style={{ textAlign: "center" }}>
        {state.tvConnected ? null : "A TV está desconectada. Quando voltar, a sala continua. "}
        {missing > 0 ? `Esperando mais gente (mínimo ${state.minPlayers} jogadores).` : "Já tem gente suficiente!"}
      </p>
      <ul className="imp-people" aria-label="Quem está na sala">
        {state.players.map((p) => (
          <li key={p.id} className={`imp-person${p.id === me?.id ? " imp-person-me" : ""}${p.connected ? "" : " imp-person-off"}`}>
            <Avatar avatar={p.avatar} name={p.nickname} size={40} />
            <span className="imp-pname">{p.nickname}</span>
            <span aria-label={state.ready.includes(p.id) ? "pronto" : "não pronto"}>{state.ready.includes(p.id) ? "✅" : ""}</span>
          </li>
        ))}
      </ul>
    </>
  );
}

export function PhoneGenreVote({ conn, state, me, clockOffset }: Props) {
  const vote = state.genreVote!;
  const [choice, setChoice] = useState<string | null>(null);
  const voted = !!me && vote.voted.includes(me.id);
  return (
    <>
      <div className="imp-row-between">
        <h2 className="imp-h2">🗳️ Vote no gênero</h2>
        <Timer endsAt={state.phaseEndsAt} clockOffset={clockOffset} />
      </div>
      <p className="imp-hint">Você pode mudar o voto até acabar o tempo.</p>
      <ul className="imp-genres">
        {vote.options.map((g) => (
          <li key={g.id}>
            <button
              className={`imp-genre${choice === g.id ? " imp-genre-on" : ""}`}
              aria-pressed={choice === g.id}
              onClick={() => {
                setChoice(g.id);
                conn.send("vote", { genreId: g.id });
              }}
            >
              <span aria-hidden="true">{g.emoji}</span> {g.name}
            </button>
          </li>
        ))}
      </ul>
      <p className="imp-hint" style={{ textAlign: "center" }}>
        {voted ? "✅ Voto registrado. Olhe para a TV!" : "Escolha um gênero."}
      </p>
    </>
  );
}

export function PhoneRoulette({ state }: Props) {
  return (
    <LookAtTv>
      <b>A roleta está girando…</b>
      <br />
      {state.roulette ? "Olhe para a TV!" : null}
    </LookAtTv>
  );
}

const EMOJIS = ["🕷️", "🦸", "🏝️", "🍕", "👻", "🚀", "🐧", "🎸", "🌋", "🧀", "🤖", "🦖", "⚽", "🧙", "🔥", "💡", "🐙", "🎂", "🌈", "🏰", "🛸", "🐶", "📚", "🎬"];

export function PhoneWriting({ conn, state, task, clockOffset }: Props & { task: WritingTask | null }) {
  const w = state.writing!;
  const [title, setTitle] = useState("");
  const [caption, setCaption] = useState("");
  const [emoji, setEmoji] = useState(EMOJIS[0] as string);
  const [sentRound, setSentRound] = useState(0);
  const owner = task ? who(state, task.deckOwnerId) : undefined;
  const sent = sentRound === w.round || !task;
  const last = w.round === w.rounds;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim() || sent) return;
    conn.send("submit", { title, caption, emoji });
    setSentRound(w.round);
    setTitle("");
    setCaption("");
  };

  return (
    <>
      <div className="imp-row-between">
        <h2 className="imp-h2">
          ✍️ Slide {w.round} de {w.rounds}
        </h2>
        <Timer endsAt={state.phaseEndsAt} clockOffset={clockOffset} />
      </div>

      {sent ? (
        <LookAtTv>
          <b>Slide entregue! ✅</b>
          <br />
          Esperando os outros… Quando todos entregarem, vem a próxima rodada.
        </LookAtTv>
      ) : (
        task && (
          <form className="imp-card" onSubmit={submit}>
            <p>
              Você está fazendo um slide para a apresentação de <b>{owner?.avatar} {owner?.nickname}</b>. Segredo: ele ainda não sabe de nada!
            </p>
            {task.theme ? (
              <p className="imp-prompt">
                Comece falando de: <b>{task.theme}</b>
                <br />
                <small>
                  Gênero: {task.genre.emoji} {task.genre.name}
                </small>
              </p>
            ) : (
              task.previous && (
                <div className="imp-prev" aria-label="Slide anterior">
                  <small>Slide anterior</small>
                  <div className="imp-prev-emoji">{task.previous.emoji}</div>
                  <b>{task.previous.title}</b>
                  {task.previous.caption && <span>{task.previous.caption}</span>}
                </div>
              )
            )}
            <p className="imp-hint">{last ? "🏁 Último slide: feche a história com uma surpresa!" : task.theme ? "Escreva o primeiro slide do tema." : "Continue a história… e de repente faça ela virar para outro assunto! 🌀"}</p>
            <label className="field">
              <span className="field-label">Título do slide</span>
              <input className="input" value={title} maxLength={SLIDE_LIMITS.title} onChange={(e) => setTitle(e.target.value)} placeholder="Ex.: Teias de aranha" autoComplete="off" />
            </label>
            <label className="field">
              <span className="field-label">Frase curta (opcional)</span>
              <input className="input" value={caption} maxLength={SLIDE_LIMITS.caption} onChange={(e) => setCaption(e.target.value)} placeholder="Ex.: Elas tecem em 30 minutos" autoComplete="off" />
            </label>
            <fieldset className="field">
              <legend className="field-label">Figura</legend>
              <div className="imp-emojis">
                {EMOJIS.map((e) => (
                  <button type="button" key={e} className={`imp-emoji${emoji === e ? " imp-emoji-on" : ""}`} aria-pressed={emoji === e} onClick={() => setEmoji(e)}>
                    {e}
                  </button>
                ))}
              </div>
            </fieldset>
            <button className="imp-btn imp-btn-big" type="submit" disabled={!title.trim()}>
              Entregar slide
            </button>
          </form>
        )
      )}
    </>
  );
}

export function PhoneIntro({ state, me }: Props) {
  const p = state.presentation!;
  const presenter = who(state, p.presenterId);
  const assistant = who(state, p.assistantId);
  const role = me?.id === p.presenterId ? "presenter" : me?.id === p.assistantId ? "assistant" : "audience";
  return (
    <LookAtTv>
      {role === "presenter" ? (
        <>
          <b>🎤 Você apresenta!</b>
          <br />
          Vai ver os slides pela primeira vez, ao vivo. Fique de pé, olhe para a TV e improvise.
        </>
      ) : role === "assistant" ? (
        <>
          <b>🖱️ Você é o assistente!</b>
          <br />
          Quando {presenter?.nickname} pedir “próximo!”, aperte o botão que vai aparecer aqui.
        </>
      ) : (
        <>
          <b>🎤 {presenter?.nickname} vai apresentar</b>
          <br />
          Assistente: {assistant?.nickname}. Vocês são a plateia: se o slide travar, votem para pular.
        </>
      )}
    </LookAtTv>
  );
}

export function PhonePresenting({ conn, state, me }: Props) {
  const p = state.presentation!;
  const presenter = who(state, p.presenterId);
  const iVoted = !!me && p.skipVotes.includes(me.id);
  if (me?.id === p.presenterId) {
    return (
      <LookAtTv>
        <b>🎤 Apresente!</b>
        <br />
        Olhe para a TV e fale sobre o slide. Peça “próximo!” ao assistente quando quiser avançar.
      </LookAtTv>
    );
  }
  return (
    <>
      {me?.id === p.assistantId && (
        <section className="imp-card">
          <h2 className="imp-h2">🖱️ Você é o assistente</h2>
          <p className="imp-hint">Passe o slide quando {presenter?.nickname} pedir.</p>
          <button className="imp-btn imp-btn-big imp-btn-go" onClick={() => conn.send("next", {})}>
            Próximo slide ▶
          </button>
          <p className="imp-hint">
            Slide {p.slideIndex + 1} de {p.slideCount}
          </p>
        </section>
      )}
      <section className="imp-card">
        <h2 className="imp-h2">👀 Plateia</h2>
        <p className="imp-hint">{presenter?.nickname} está apresentando. Olhe para a TV!</p>
        <button className={`imp-btn imp-btn-big${iVoted ? " imp-btn-on" : ""}`} disabled={iVoted} onClick={() => conn.send("skip", {})}>
          {iVoted ? "⏭ Voto enviado" : "⏭ Pular este slide"}
        </button>
        <p className="imp-hint" style={{ textAlign: "center" }}>
          {p.skipVotes.length} de {p.skipNeeded} votos para pular
        </p>
      </section>
    </>
  );
}

export function PhoneEnded({ conn }: Props) {
  return (
    <>
      <LookAtTv>
        <b>🎉 Fim da apresentação!</b>
        <br />
        Obrigado por jogar.
      </LookAtTv>
      <button className="imp-btn imp-btn-big" onClick={() => conn.send("restart", {})}>
        🔁 Jogar de novo
      </button>
    </>
  );
}
