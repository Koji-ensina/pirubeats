"use client";

import { useEffect, useState, type ReactNode } from "react";
import { QRCodeSVG } from "qrcode.react";
import { genreById, missingPlayers, type FeedItem, type GenreOption, type PublicPlayer, type PublicRoomState } from "@cronobeat/improvisa";
import { Avatar } from "@/components/Avatar";
import { useCountdown } from "@/lib/improvisa/useCountdown";

interface ViewProps {
  state: PublicRoomState;
  clockOffset: number;
}

const who = (state: PublicRoomState, id: string): PublicPlayer | undefined => state.players.find((p) => p.id === id);

function Person({ p, mark }: { p: PublicPlayer; mark?: ReactNode }) {
  return (
    <li className={`tv-person${p.connected ? "" : " tv-person-off"}`}>
      <Avatar avatar={p.avatar} name={p.nickname} size={96} />
      <span className="tv-pname">{p.nickname}</span>
      {mark}
    </li>
  );
}

function Clock({ endsAt, clockOffset }: { endsAt: number | null; clockOffset: number }) {
  const left = useCountdown(endsAt, clockOffset);
  if (left === null) return null;
  return <span className={`tv-clock${left <= 5 ? " tv-clock-low" : ""}`}>⏱ {left}s</span>;
}

/* ------------------------------------------------------------------ */

export function TvLobby({ state, joinUrl }: { state: PublicRoomState; joinUrl: string }) {
  const missing = missingPlayers(state);
  const host = joinUrl.replace(/^https?:\/\//, "").replace(/\/p\/[A-Z]+$/, "/entrar");
  const online = state.players.filter((p) => p.connected);
  const waitingFor = online.filter((p) => !state.ready.includes(p.id));
  return (
    <main className="tv">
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
        <p className="tv-sub">Quando todo mundo apertar <b>Estou pronto</b> no celular, o jogo começa sozinho.</p>

        {state.players.length === 0 ? (
          <div className="tv-empty">Esperando o primeiro jogador entrar…</div>
        ) : (
          <ul className="tv-people">
            {state.players.map((p) => (
              <Person key={p.id} p={p} mark={<span className={`tv-ready${state.ready.includes(p.id) ? " tv-ready-on" : ""}`}>{state.ready.includes(p.id) ? "✅ pronto" : "⏳ não pronto"}</span>} />
            ))}
          </ul>
        )}

        {missing > 0 ? (
          <p className="tv-status">
            ⏳ {missing === 1 ? "Falta 1 pessoa" : `Faltam ${missing} pessoas`} (mínimo {state.minPlayers}, até {state.maxPlayers})
          </p>
        ) : waitingFor.length > 0 ? (
          <p className="tv-status">⏳ Esperando {waitingFor.map((p) => p.nickname).join(", ")} ficar pronto</p>
        ) : (
          <p className="tv-status tv-status-ready">✅ Todos prontos!</p>
        )}
      </section>
    </main>
  );
}

/* ------------------------------------------------------------------ */

function GenreCard({ g, votes, winner }: { g: GenreOption; votes?: number; winner?: boolean }) {
  return (
    <li className={`tv-genre${winner ? " tv-genre-win" : ""}`}>
      <span className="tv-genre-emoji" aria-hidden="true">
        {g.emoji}
      </span>
      <span className="tv-genre-name">{g.name}</span>
      {genreById(g.id)?.blurb && <span className="tv-genre-blurb">{genreById(g.id)?.blurb}</span>}
      {votes !== undefined && <span className="tv-genre-votes">{votes === 1 ? "1 voto" : `${votes} votos`}</span>}
    </li>
  );
}

export function TvGenreVote({ state, clockOffset }: ViewProps) {
  const vote = state.genreVote!;
  const online = state.players.filter((p) => p.connected);
  return (
    <main className="tv-stage">
      <header className="tv-head">
        <h2 className="tv-title">🗳️ Qual gênero de apresentação?</h2>
        <Clock endsAt={state.phaseEndsAt} clockOffset={clockOffset} />
      </header>
      <p className="tv-sub">Votem pelo celular. A roleta sorteia entre os mais votados.</p>
      <ul className="tv-genres">
        {vote.options.map((g) => (
          <GenreCard key={g.id} g={g} />
        ))}
      </ul>
      <ul className="tv-voters" aria-label="Quem já votou">
        {online.map((p) => (
          <li key={p.id} className={vote.voted.includes(p.id) ? "tv-voter tv-voter-on" : "tv-voter"}>
            <Avatar avatar={p.avatar} name={p.nickname} size={56} />
            <span>{vote.voted.includes(p.id) ? "✅" : "…"}</span>
          </li>
        ))}
      </ul>
    </main>
  );
}

/** Roleta: um destaque que percorre os candidatos, desacelera e para no vencedor. */
export function TvRoulette({ state }: ViewProps) {
  const r = state.roulette!;
  const winnerIdx = Math.max(0, r.candidates.findIndex((c) => c.id === r.winnerId));
  const [active, setActive] = useState(0);
  const [done, setDone] = useState(false);

  useEffect(() => {
    const n = r.candidates.length;
    const steps = n * 3 + winnerIdx + (winnerIdx === 0 && n > 1 ? 0 : 0);
    let i = 0;
    let timer: ReturnType<typeof setTimeout>;
    const tickStep = () => {
      setActive(i % n);
      if (i >= steps) {
        setDone(true);
        return;
      }
      i++;
      const progress = i / steps;
      timer = setTimeout(tickStep, 70 + progress * progress * 520);
    };
    tickStep();
    return () => clearTimeout(timer);
  }, [r.candidates.length, winnerIdx]);

  const winner = r.candidates[winnerIdx] as GenreOption;
  return (
    <main className="tv-stage">
      <h2 className="tv-title">🎰 Sorteando o gênero…</h2>
      <ul className="tv-genres tv-roulette">
        {r.candidates.map((g, i) => (
          <li key={g.id} className={`tv-genre${active === i ? " tv-genre-hot" : ""}${done && i === winnerIdx ? " tv-genre-win" : ""}`}>
            <span className="tv-genre-emoji" aria-hidden="true">
              {g.emoji}
            </span>
            <span className="tv-genre-name">{g.name}</span>
            <span className="tv-genre-votes">{r.counts[g.id] === 1 ? "1 voto" : `${r.counts[g.id] ?? 0} votos`}</span>
          </li>
        ))}
      </ul>
      <p className={`tv-big${done ? " tv-big-on" : ""}`} aria-live="polite">
        {done ? `${winner.emoji} ${winner.name}!` : "\u00a0"}
      </p>
    </main>
  );
}

export function TvWriting({ state, clockOffset }: ViewProps) {
  const w = state.writing!;
  const online = state.players.filter((p) => p.connected);
  return (
    <main className="tv-stage">
      <header className="tv-head">
        <h2 className="tv-title">
          ✍️ Criando os slides <small>slide {w.round} de {w.rounds}</small>
        </h2>
        <Clock endsAt={state.phaseEndsAt} clockOffset={clockOffset} />
      </header>
      <p className="tv-sub">
        Gênero: <b>{state.genre?.emoji} {state.genre?.name}</b>. Cada um escreve, em segredo, um slide para a apresentação de outra pessoa, continuando o slide anterior.
      </p>
      <p className="tv-sub">{w.lastCall ? "⏰ Última chamada: quem falta tem poucos segundos!" : "👀 Quem vai apresentar: não espie o celular dos outros!"}</p>
      <ul className="tv-people">
        {online.map((p) => (
          <Person key={p.id} p={p} mark={<span className={`tv-ready${w.submitted.includes(p.id) ? " tv-ready-on" : ""}`}>{w.submitted.includes(p.id) ? "✅ entregou" : "✏️ escrevendo…"}</span>} />
        ))}
      </ul>
    </main>
  );
}

export function TvIntro({ state }: ViewProps) {
  const p = state.presentation!;
  const presenter = who(state, p.presenterId);
  const assistant = who(state, p.assistantId);
  return (
    <main className="tv-stage tv-center-stage">
      <p className="tv-sub">
        Apresentação {p.deckIndex + 1} de {p.decks}
      </p>
      <h2 className="tv-title">🎤 Quem apresenta</h2>
      {presenter && (
        <div className="tv-spot">
          <Avatar avatar={presenter.avatar} name={presenter.nickname} size={160} />
          <span className="tv-spot-name">{presenter.nickname}</span>
        </div>
      )}
      <p className="tv-sub">
        Você vai ver os slides pela primeira vez, ao vivo. Improvise! Olhe para a TV e peça o próximo slide ao assistente: <b>{assistant?.avatar} {assistant?.nickname}</b>.
      </p>
      <p className="tv-sub">A plateia pode votar para pular o slide pelo celular.</p>
    </main>
  );
}

/** Chat da live no canto da TV: fundo transparente, mensagens que somem, reações que sobem e chuva de emojis. */
function LiveOverlay({ state, clockOffset }: ViewProps) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 400);
    return () => clearInterval(id);
  }, []);
  const server = now + clockOffset;
  const recent = (kinds: FeedItem["kind"][], ms: number) => state.feed.filter((f) => kinds.includes(f.kind) && server - f.at < ms);
  const lines = recent(["chat", "ghost", "system"], 16_000).slice(-6);
  const hearts = recent(["reaction"], 3_500).slice(-14);
  const rains = recent(["rain"], 4_500).slice(-2);
  const pinned = state.presentation?.pinned;
  return (
    <div className="live" aria-live="polite">
      {pinned && server < pinned.until && (
        <div className="live-pin" key={pinned.until}>
          📌 <b>{pinned.by}</b> perguntou: <span>{pinned.text}</span>
        </div>
      )}
      <ul className="live-lines">
        {lines.map((m) => (
          <li key={m.id} className={`live-msg live-k-${m.kind}`}>
            <span className="live-ava" aria-hidden="true">
              {m.avatar}
            </span>
            <b>{m.name}</b>
            <span>{m.text}</span>
          </li>
        ))}
      </ul>
      {hearts.map((m) => (
        <span key={m.id} className="live-react" style={{ left: `${72 + ((m.id * 37) % 24)}%`, animationDelay: `${(m.id % 5) * 60}ms` }}>
          {m.text}
        </span>
      ))}
      {rains.flatMap((m) =>
        Array.from({ length: 16 }, (_, i) => (
          <span key={`${m.id}-${i}`} className="live-rain" style={{ left: `${(i * 6.4 + ((m.id * 13) % 7)) % 98}%`, animationDelay: `${(i % 8) * 140}ms`, animationDuration: `${2200 + ((i * 211) % 1400)}ms` }}>
            {m.text}
          </span>
        )),
      )}
    </div>
  );
}

/** Barra que esvazia até o slide passar sozinho. */
function SlideTimer({ endsAt, ms, clockOffset }: { endsAt: number | null; ms: number; clockOffset: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(id);
  }, []);
  if (endsAt === null) return null;
  const left = Math.max(0, Math.min(1, (endsAt - (now + clockOffset)) / ms));
  return (
    <div className="tv-timer" aria-hidden="true">
      <div className={`tv-timer-bar${left < 0.25 ? " tv-timer-low" : ""}`} style={{ width: `${left * 100}%` }} />
    </div>
  );
}

export function TvPresenting({ state, clockOffset }: ViewProps) {
  const p = state.presentation!;
  const presenter = who(state, p.presenterId);
  const assistant = who(state, p.assistantId);
  const slide = p.slide;
  const author = slide ? who(state, slide.authorId) : undefined;
  return (
    <main className="tv-show">
      <div className="tv-slide" key={`${p.deckIndex}-${p.slideIndex}`}>
        <span className="tv-slide-emoji" aria-hidden="true">
          {slide?.emoji}
        </span>
        <h2 className="tv-slide-title">{slide?.title}</h2>
        {slide?.caption && <p className="tv-slide-caption">{slide.caption}</p>}
      </div>
      <LiveOverlay state={state} clockOffset={clockOffset} />
      <SlideTimer endsAt={p.slideEndsAt} ms={p.slideMs} clockOffset={clockOffset} />
      <footer className="tv-bar">
        <span>
          🎤 <b>{presenter?.nickname}</b>
        </span>
        <span>
          🖱️ assistente: <b>{assistant?.nickname}</b>
        </span>
        <span>
          Slide {p.slideIndex + 1}/{p.slideCount}
          {author ? ` · feito por ${author.nickname}` : ""}
        </span>
        <span className="tv-skip" title="Votos para pular o slide">
          ⏭ {p.skipVotes.length}/{p.skipNeeded}
        </span>
      </footer>
    </main>
  );
}

export function TvRating({ state, clockOffset }: ViewProps) {
  const r = state.rating!;
  const presenter = who(state, r.presenterId);
  const left = useCountdown(state.phaseEndsAt, clockOffset);
  return (
    <main className="tv-stage tv-center-stage">
      <h2 className="tv-title">
        ⭐ Dê estrelas para {presenter?.avatar} {presenter?.nickname}! <small>{left ?? 0}s</small>
      </h2>
      <ol className="tv-strip">
        {r.slides.map((sl, i) => (
          <li key={i} className={i === r.pivotSlide ? "tv-strip-pivot" : ""}>
            <span className="tv-strip-emoji" aria-hidden="true">
              {sl.emoji}
            </span>
            <b>{sl.title}</b>
            <small>✍️ {who(state, sl.authorId)?.nickname}</small>
            {i === r.pivotSlide && <em>🌀 virada para {r.pivot}</em>}
          </li>
        ))}
      </ol>
      <p className="tv-sub">
        {r.voted.length} de {state.players.length - 1} já avaliaram. Olhem o celular!
      </p>
    </main>
  );
}

/** Revelação da corrente: mostra, uma a uma, cada apresentação com o autor de cada slide. */
function ChainViewer({ state }: { state: PublicRoomState }) {
  const chains = state.results?.chains ?? [];
  const [i, setI] = useState(0);
  useEffect(() => {
    if (chains.length < 2) return;
    const id = setInterval(() => setI((x) => (x + 1) % chains.length), 9000);
    return () => clearInterval(id);
  }, [chains.length]);
  const c = chains[i];
  if (!c) return null;
  const owner = who(state, c.ownerId);
  return (
    <section className="tv-chain" key={i}>
      <h3>
        🔗 A corrente de {owner?.avatar} {owner?.nickname}: <i>{c.theme}</i> → 🌀 <i>{c.pivot}</i>
      </h3>
      <ol className="tv-strip tv-strip-small">
        {c.slides.map((sl, k) => (
          <li key={k} className={k === c.pivotSlide ? "tv-strip-pivot" : ""} style={{ animationDelay: `${k * 350}ms` }}>
            <span className="tv-strip-emoji" aria-hidden="true">
              {sl.emoji}
            </span>
            <b>{sl.title}</b>
            <small>✍️ {who(state, sl.authorId)?.nickname}</small>
          </li>
        ))}
      </ol>
    </section>
  );
}

export function TvEnded({ state }: ViewProps) {
  const res = state.results;
  const medals = ["🥇", "🥈", "🥉"];
  const name = (id: string) => who(state, id);
  return (
    <main className="tv-stage tv-results">
      <h2 className="tv-title">🏆 Resultado da noite</h2>
      {res && (
        <div className="tv-awards">
          <div className="tv-award">
            <small>Melhor apresentação</small>
            {res.ranking[0] && res.ranking[0].votes > 0 ? (
              <>
                <b>
                  {name(res.ranking[0].presenterId)?.avatar} {name(res.ranking[0].presenterId)?.nickname}
                </b>
                <span>{res.ranking[0].avg.toFixed(1)} ★</span>
              </>
            ) : (
              <b>—</b>
            )}
          </div>
          <div className="tv-award">
            <small>Melhor slide</small>
            {res.bestSlide ? (
              <>
                <b>
                  {res.bestSlide.slide.emoji} {res.bestSlide.slide.title}
                </b>
                <span>✍️ {name(res.bestSlide.slide.authorId)?.nickname} · {res.bestSlide.picks} votos</span>
              </>
            ) : (
              <b>—</b>
            )}
          </div>
          <div className="tv-award">
            <small>Melhor virada</small>
            {res.bestPivot ? (
              <>
                <b>
                  🌀 {res.bestPivot.destination}
                </b>
                <span>✍️ {name(res.bestPivot.slide.authorId)?.nickname} · {res.bestPivot.yes} “colou”</span>
              </>
            ) : (
              <b>—</b>
            )}
          </div>
        </div>
      )}
      {res && (
        <ol className="tv-rank">
          {res.ranking.map((r, k) => (
            <li key={r.presenterId}>
              {medals[k] ?? "🎤"} {name(r.presenterId)?.avatar} {name(r.presenterId)?.nickname} <b>{r.votes ? `${r.avg.toFixed(1)} ★` : "—"}</b>
            </li>
          ))}
        </ol>
      )}
      <ChainViewer state={state} />
      <p className="tv-sub">Para jogar de novo com a mesma turma, toquem em “Jogar de novo” no celular.</p>
    </main>
  );
}
