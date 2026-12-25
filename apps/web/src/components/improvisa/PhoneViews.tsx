"use client";

import { useEffect, useState, type FormEvent } from "react";
import { CHAT, SLIDE_LIMITS, genreById, missingPlayers, type PublicPlayer, type PublicRoomState, type WritingTask } from "@cronobeat/improvisa";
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
              {genreById(g.id)?.blurb && <small className="imp-genre-blurb">{genreById(g.id)?.blurb}</small>}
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

const STEP_HINT: Record<WritingTask["step"], string> = {
  open: "Escreva o primeiro slide do tema.",
  continue: "Continue a história, aproximando-se aos poucos de outro assunto…",
  pivot: "Tem que virar agora, mas com lógica (ou com uma falsa lógica bem convincente).",
  close: "🏁 Último slide: feche a apresentação com uma surpresa!",
};

const EMOJIS = ["🕷️", "🦸", "🏝️", "🍕", "👻", "🚀", "🐧", "🎸", "🌋", "🧀", "🤖", "🦖", "⚽", "🧙", "🔥", "💡", "🐙", "🎂", "🌈", "🏰", "🛸", "🐶", "📚", "🎬"];

export function PhoneWriting({ conn, state, task, clockOffset }: Props & { task: WritingTask | null }) {
  const w = state.writing!;
  const [title, setTitle] = useState("");
  const [caption, setCaption] = useState("");
  const [emoji, setEmoji] = useState(EMOJIS[0] as string);
  const [sentRound, setSentRound] = useState(0);
  const [idea, setIdea] = useState<string | null>(null);
  const owner = task ? who(state, task.deckOwnerId) : undefined;
  const sent = sentRound === w.round || !task;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim() || sent) return;
    conn.send("submit", { title, caption, emoji });
    setSentRound(w.round);
    setTitle("");
    setCaption("");
    setIdea(null);
  };

  /** Sorteia uma ideia de virada do gênero (evita repetir a que já está na tela). */
  const askIdea = () => {
    const twists = genreById(task?.genre.id ?? "")?.twists ?? [];
    if (!twists.length) return;
    const options = twists.filter((t) => t !== idea);
    setIdea(options[Math.floor(Math.random() * options.length)] ?? null);
  };

  return (
    <>
      <div className="imp-row-between">
        <h2 className="imp-h2">
          ✍️ Slide {w.round} de {w.rounds}
        </h2>
        <Timer endsAt={state.phaseEndsAt} clockOffset={clockOffset} />
      </div>

      {w.lastCall && !sent && <p className="imp-banner">⏰ Última chamada! Entregue logo.</p>}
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
            {task.theme && (
              <p className="imp-prompt">
                Comece falando de: <b>{task.theme}</b>
                <br />
                <small>
                  Gênero: {task.genre.emoji} {task.genre.name}
                </small>
              </p>
            )}
            {task.previous && (
              <div className="imp-prev" aria-label="Slide anterior">
                <small>Slide anterior</small>
                <div className="imp-prev-emoji">{task.previous.emoji}</div>
                <b>{task.previous.title}</b>
                {task.previous.caption && <span>{task.previous.caption}</span>}
              </div>
            )}
            {task.pivot && (
              <p className="imp-prompt imp-prompt-pivot">
                🌀 É a hora da virada! Leve a história até: <b>{task.pivot}</b>
                <br />
                <small>Faça uma ponte esperta com o slide anterior, sem pular de repente.</small>
              </p>
            )}
            <p className="imp-hint">{STEP_HINT[task.step]}</p>
            <button type="button" className="imp-btn imp-btn-idea" onClick={askIdea}>
              💡 Me dá uma ideia
            </button>
            {idea && (
              <p className="imp-idea" role="status">
                {idea}
              </p>
            )}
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
            <p className="imp-hint">👀 O que você escrever aparece na TV para todo mundo. Mantenha leve!</p>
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

/** Chat da live no celular: reações, mensagem e ferramentas de caos. */
function PhoneChat({ conn, state, clockOffset }: Props) {
  const [text, setText] = useState("");
  const [busyUntil, setBusyUntil] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(id);
  }, []);
  void clockOffset;
  const cooling = now < busyUntil;
  const chaos = (kind: "pin" | "rain" | "back") => {
    setBusyUntil(Date.now() + 15_000);
    conn.send("chaos", { kind });
  };
  const send = (e: FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    conn.send("chat", { text });
    setText("");
  };
  return (
    <section className="imp-card">
      <h2 className="imp-h2">💬 Chat da live</h2>
      <div className="imp-reacts">
        {CHAT.reactions.map((emoji) => (
          <button key={emoji} type="button" className="imp-react" aria-label={`Reagir ${emoji}`} onClick={() => conn.send("react", { emoji })}>
            {emoji}
          </button>
        ))}
      </div>
      <form className="imp-chat-form" onSubmit={send}>
        <input className="input" value={text} maxLength={CHAT.textMax} placeholder="Mande uma mensagem pra TV…" aria-label="Mensagem do chat" onChange={(e) => setText(e.target.value)} />
        <button className="imp-btn" type="submit" disabled={!text.trim()}>
          Enviar
        </button>
      </form>
      <p className="imp-hint">Caos da plateia {cooling ? "(esperando um pouco…)" : ""}</p>
      <div className="imp-chaos">
        <button className="imp-btn" type="button" disabled={cooling} onClick={() => chaos("pin")}>
          📌 Fixar pergunta
        </button>
        <button className="imp-btn" type="button" disabled={cooling} onClick={() => chaos("rain")}>
          🌧️ Chuva de emojis
        </button>
        <button className="imp-btn" type="button" disabled={cooling || state.presentation?.slideIndex === 0} onClick={() => chaos("back")}>
          ⏪ Voltar slide
        </button>
      </div>
    </section>
  );
}

export function PhonePresenting({ conn, state, me, clockOffset }: Props) {
  const p = state.presentation!;
  const presenter = who(state, p.presenterId);
  const iVoted = !!me && p.skipVotes.includes(me.id);
  const wait = useCountdown(p.canAdvanceAt, clockOffset);
  const tooEarly = wait !== null && wait > 0;
  if (me?.id === p.presenterId) {
    return (
      <LookAtTv>
        <b>🎤 Apresente!</b>
        <br />
        Olhe para a TV e fale sobre o slide: cada um dura {Math.round(p.slideMs / 1000)} segundos. Peça “próximo!” ao assistente quando quiser avançar.
        <br />
        Gênero: {state.genre?.emoji} {state.genre?.name} · slide {p.slideIndex + 1} de {p.slideCount}
      </LookAtTv>
    );
  }
  return (
    <>
      {me?.id === p.assistantId && (
        <section className="imp-card">
          <h2 className="imp-h2">🖱️ Você é o assistente</h2>
          <p className="imp-hint">Passe o slide quando {presenter?.nickname} pedir.</p>
          <button className="imp-btn imp-btn-big imp-btn-go" disabled={tooEarly} onClick={() => conn.send("next", {})}>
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
        <button className={`imp-btn imp-btn-big${iVoted ? " imp-btn-on" : ""}`} disabled={iVoted || tooEarly} onClick={() => conn.send("skip", {})}>
          {iVoted ? "⏭ Voto enviado" : "⏭ Pular este slide"}
        </button>
        <p className="imp-hint" style={{ textAlign: "center" }}>
          {p.skipVotes.length} de {p.skipNeeded} votos para pular
        </p>
      </section>
      <PhoneChat conn={conn} state={state} me={me} clockOffset={clockOffset} />
    </>
  );
}

function SlideChip({ state, slide }: { state: PublicRoomState; slide: { emoji: string; title: string; authorId: string } }) {
  return (
    <span className="imp-chip-slide">
      <span aria-hidden="true">{slide.emoji}</span> <b>{slide.title}</b>
      <small> · {who(state, slide.authorId)?.nickname ?? "?"}</small>
    </span>
  );
}

/** Depois de cada apresentação: estrelas, slide favorito e se a virada colou. */
export function PhoneRating({ conn, state, me, clockOffset }: Props) {
  const r = state.rating!;
  const presenter = who(state, r.presenterId);
  const sent = !!me && r.voted.includes(me.id);
  const [stars, setStars] = useState(0);
  const [best, setBest] = useState<number | null>(null);
  const [pivotOk, setPivotOk] = useState<boolean | null>(null);
  if (me?.id === r.presenterId) {
    return (
      <LookAtTv>
        <b>👏 Você mandou bem!</b>
        <br />A plateia está dando estrelas. <Timer endsAt={state.phaseEndsAt} clockOffset={clockOffset} />
        <br />
        {r.voted.length} avaliações até agora
      </LookAtTv>
    );
  }
  const submit = () => {
    if (stars > 0) conn.send("rate", { stars, bestSlide: best, pivotOk });
  };
  return (
    <section className="imp-card">
      <h2 className="imp-h2">
        ⭐ Como foi {presenter?.avatar} {presenter?.nickname}? <Timer endsAt={state.phaseEndsAt} clockOffset={clockOffset} />
      </h2>
      <div className="imp-stars" role="radiogroup" aria-label="Estrelas">
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" role="radio" aria-checked={stars === n} aria-label={`${n} estrela${n > 1 ? "s" : ""}`} className={`imp-star${n <= stars ? " imp-star-on" : ""}`} onClick={() => setStars(n)}>
            ★
          </button>
        ))}
      </div>
      <p className="imp-hint">Qual foi o melhor slide?</p>
      <div className="imp-pick">
        {r.slides.map((sl, i) => (
          <button key={i} type="button" className={`imp-opt${best === i ? " imp-opt-on" : ""}`} aria-pressed={best === i} onClick={() => setBest(best === i ? null : i)}>
            <SlideChip state={state} slide={sl} />
          </button>
        ))}
      </div>
      <p className="imp-hint">
        🌀 A virada para <b>{r.pivot}</b> colou?
      </p>
      <div className="imp-row2">
        <button type="button" className={`imp-btn${pivotOk === true ? " imp-btn-on" : ""}`} aria-pressed={pivotOk === true} onClick={() => setPivotOk(pivotOk === true ? null : true)}>
          👍 Colou
        </button>
        <button type="button" className={`imp-btn${pivotOk === false ? " imp-btn-on" : ""}`} aria-pressed={pivotOk === false} onClick={() => setPivotOk(pivotOk === false ? null : false)}>
          👎 Forçou
        </button>
      </div>
      <button className="imp-btn imp-btn-big" disabled={stars === 0} onClick={submit}>
        {sent ? "✔ Enviado (toque para atualizar)" : "Enviar avaliação"}
      </button>
    </section>
  );
}

export function PhoneEnded({ conn, state, me }: Props) {
  const res = state.results;
  const myRank = res && me ? res.ranking.findIndex((x) => x.presenterId === me.id) : -1;
  const mine = res && me ? res.chains.find((c) => c.ownerId === me.id) : undefined;
  const medal = ["🥇", "🥈", "🥉"][myRank] ?? "🎤";
  return (
    <>
      <LookAtTv>
        <b>🎉 Fim da partida!</b>
        <br />
        Olhe os resultados na TV.
      </LookAtTv>
      {res && myRank >= 0 && (
        <section className="imp-card">
          <h2 className="imp-h2">
            {medal} Sua apresentação: {res.ranking[myRank]!.votes ? `${res.ranking[myRank]!.avg.toFixed(1)} ★` : "sem votos"}
          </h2>
          {res.ranking[0] && <p className="imp-hint">Melhor apresentação da noite: {who(state, res.ranking[0].presenterId)?.nickname} ({res.ranking[0].avg.toFixed(1)} ★)</p>}
        </section>
      )}
      {mine && (
        <section className="imp-card">
          <h2 className="imp-h2">🔗 Quem escreveu o quê na sua apresentação</h2>
          <p className="imp-hint">
            Tema: <b>{mine.theme}</b> · virada para <b>{mine.pivot}</b>
          </p>
          <ol className="imp-chain">
            {mine.slides.map((sl, i) => (
              <li key={i}>
                <SlideChip state={state} slide={sl} /> {i === mine.pivotSlide && "🌀"}
              </li>
            ))}
          </ol>
        </section>
      )}
      <button className="imp-btn imp-btn-big" onClick={() => conn.send("restart", {})}>
        🔁 Jogar de novo
      </button>
    </>
  );
}
