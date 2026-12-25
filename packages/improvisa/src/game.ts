import { addPlayer, createRoomState, removePlayer, setPlayerConnected, setTvConnected } from "./lobby";
import { GENRES, genreById, toOption, type Genre } from "./genres";
import { maskBadWords } from "./moderation";
import { PIVOTS } from "./pivots";
import { CHAT, RATING, SLIDE_LIMITS, type ChaosKind, type ErrorCode, type FeedItem, type FeedKind, type GameMode, type PublicRoomState, type ResultsPublic, type Slide, type WritingTask } from "./types";

/**
 * Regras do Improvisa como funções puras: `apply` e `tick` recebem o estado e devolvem outro (o original
 * nunca é alterado). O servidor só cuida de rede e relógio.
 *
 * Criação em corrente paralela: cada jogador tem um deck "dono" (que ele apresentará). Na rodada r (1..R),
 * o jogador de posição a escreve um slide para o deck (a + r) mod n: ninguém escreve no próprio deck, cada
 * deck recebe um slide por rodada de autores diferentes, e todo mundo está ocupado ao mesmo tempo.
 */

export interface Timings {
  genreVoteMs: number;
  rouletteMs: number;
  /** Rodada 1 (precisa ler o tema e pensar). */
  writingFirstMs: number;
  /** Demais rodadas. */
  writingMs: number;
  /** Quando a maioria já entregou, o resto tem só mais este tempo. */
  lastCallMs: number;
  introMs: number;
  /** Tempo de cada slide na TV; passado esse prazo o slide avança sozinho. */
  slideMs: number;
  /** O assistente (e a plateia) só pode adiantar o slide depois deste tempo. */
  minSlideMs: number;
  /** Quanto tempo o apresentador pode ficar sem conexão antes de pularmos a vez dele. */
  presenterGraceMs: number;
  /** Silêncio no chat (ms) a partir do qual um "espectador fantasma" puxa assunto. */
  ghostColdMs: number;
  /** Intervalo mínimo entre duas mensagens do mesmo jogador. */
  chatGapMs: number;
  /** Intervalo entre duas ferramentas de caos do mesmo jogador. */
  chaosCooldownMs: number;
  /** Quanto tempo a pergunta fixada fica na TV. */
  pinMs: number;
  /** Tempo da plateia para avaliar uma apresentação (fecha antes se todos votarem). */
  ratingMs: number;
}

export const DEFAULT_TIMINGS: Timings = {
  genreVoteMs: 15_000,
  rouletteMs: 5_000,
  writingFirstMs: 60_000,
  writingMs: 45_000,
  lastCallMs: 10_000,
  introMs: 5_000,
  slideMs: 20_000,
  minSlideMs: 4_000,
  presenterGraceMs: 20_000,
  ghostColdMs: 9_000,
  chatGapMs: 1_200,
  chaosCooldownMs: 15_000,
  pinMs: 12_000,
  ratingMs: 15_000,
};

export const GAME = {
  genreOptions: 5,
  /** Slides por apresentação (= rodadas de criação), com qualquer número de jogadores. */
  rounds: 5,
  /** Teto de apresentações por partida, para ninguém esperar uma eternidade. */
  maxPresentations: 6,
  /** Fração das entregas que dispara a "última chamada" da rodada. */
  lastCallShare: 0.8,
} as const;

/** Em qual rodada a história precisa virar para o destino sorteado (a penúltima, para dar tempo de fechar). */
export function pivotRound(rounds: number): number {
  return Math.max(2, Math.min(rounds, Math.ceil(rounds / 2) + 1));
}

/**
 * Deck para o qual o jogador de posição `a` escreve na rodada `round` (1...) com `n` jogadores.
 * Nunca é o próprio deck, e em cada rodada cada deck recebe exatamente um autor.
 */
export function deckFor(a: number, round: number, n: number): number {
  return (a + 1 + ((round - 1) % (n - 1))) % n;
}

interface Deck {
  ownerId: string;
  theme: string;
  /** Destino da virada, sorteado por apresentação (só vai ao autor da rodada da virada). */
  pivot: string;
  slides: Slide[];
}

export interface GameState {
  room: PublicRoomState;
  rng: number;
  timings: Timings;
  votes: Record<string, string>;
  /** Ids dos jogadores na ordem fixa da partida. */
  seats: string[];
  /** Mesmo índice de `seats`: o deck de cada jogador. */
  decks: Deck[];
  /** Entregas da rodada atual. */
  submissions: Record<string, Slide>;
  /** Índices de deck na ordem de apresentação. */
  deckOrder: number[];
  /** Desde quando cada jogador está sem conexão (ms). */
  downSince: Record<string, number>;
  feedSeq: number;
  /** Última atividade humana no chat (ms); fantasmas só falam quando esfria. */
  lastChatAt: number;
  lastGhostAt: number;
  /** Provocações já usadas pelos fantasmas nesta partida (índices). */
  ghostUsed: number[];
  /** Último chat/reação e última ferramenta de caos de cada jogador. */
  chatAt: Record<string, number>;
  chaosAt: Record<string, number>;
  /** Avaliações por posição na ordem de apresentação e por jogador. */
  ratings: Record<number, Record<string, Rating>>;
}

interface Rating {
  stars: number;
  bestSlide: number | null;
  pivotOk: boolean | null;
}

export type Action =
  | { type: "join"; playerId: string; nickname: unknown; avatar: unknown }
  | { type: "leave"; playerId: string }
  | { type: "disconnect"; playerId: string }
  | { type: "reconnect"; playerId: string }
  | { type: "tv"; connected: boolean }
  | { type: "ready"; playerId: string; ready: boolean }
  | { type: "vote"; playerId: string; genreId: string }
  | { type: "submit"; playerId: string; title: unknown; caption: unknown; emoji: unknown }
  | { type: "next"; playerId: string }
  | { type: "skip"; playerId: string }
  | { type: "restart"; playerId: string }
  | { type: "rate"; playerId: string; stars: unknown; bestSlide?: unknown; pivotOk?: unknown }
  | { type: "chat"; playerId: string; text: unknown }
  | { type: "react"; playerId: string; emoji: unknown }
  | { type: "chaos"; playerId: string; kind: ChaosKind; emoji?: unknown };

export type Effect = { type: "task"; to: string; task: WritingTask | null };

export interface Result {
  state: GameState;
  effects: Effect[];
  error?: { code: ErrorCode; message: string };
}

export interface CreateOptions {
  code: string;
  seed: number;
  mode?: GameMode;
  timings?: Partial<Timings>;
}

export function createGame(opts: CreateOptions): GameState {
  return {
    room: createRoomState(opts.code, opts.mode ?? "role"),
    rng: opts.seed | 0,
    timings: { ...DEFAULT_TIMINGS, ...opts.timings },
    votes: {},
    seats: [],
    decks: [],
    submissions: {},
    deckOrder: [],
    downSince: {},
    feedSeq: 0,
    lastChatAt: 0,
    lastGhostAt: 0,
    ghostUsed: [],
    chatAt: {},
    chaosAt: {},
    ratings: {},
  };
}

/** O que todos podem ver. */
export function toPublic(state: GameState): PublicRoomState {
  return state.room;
}

/* ------------------------------------------------------------------ */
/* Sorteio (mulberry32, estado guardado no jogo)                        */
/* ------------------------------------------------------------------ */

function rnd(s: GameState): number {
  s.rng = (s.rng + 0x6d2b79f5) | 0;
  let t = s.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function shuffle<T>(s: GameState, list: readonly T[]): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd(s) * (i + 1));
    [a[i], a[j]] = [a[j] as T, a[i] as T];
  }
  return a;
}

const pickOne = <T>(s: GameState, list: readonly T[]): T => list[Math.floor(rnd(s) * list.length)] as T;

/* ------------------------------------------------------------------ */
/* Consultas                                                            */
/* ------------------------------------------------------------------ */

const connectedIds = (s: GameState): string[] => s.room.players.filter((p) => p.connected).map((p) => p.id);
const isConnected = (s: GameState, id: string): boolean => s.room.players.some((p) => p.id === id && p.connected);

/** Mínimo de votos para pular: maioria simples de quem pode votar (todos menos o apresentador). */
function skipNeeded(s: GameState): number {
  const presenter = s.room.presentation?.presenterId;
  const eligible = connectedIds(s).filter((id) => id !== presenter).length;
  return Math.floor(eligible / 2) + 1;
}

/** Tarefa de criação de um jogador agora (null se não é hora ou já entregou). */
export function currentTask(state: GameState, playerId: string): WritingTask | null {
  const w = state.room.writing;
  const genre = state.room.genre;
  if (state.room.phase !== "writing" || !w || !genre || state.room.phaseEndsAt === null) return null;
  const a = state.seats.indexOf(playerId);
  if (a < 0 || state.submissions[playerId]) return null;
  const deck = state.decks[deckFor(a, w.round, state.seats.length)];
  if (!deck) return null;
  const pr = pivotRound(w.rounds);
  const step = w.round === 1 ? "open" : w.round === pr ? "pivot" : w.round === w.rounds ? "close" : "continue";
  return {
    round: w.round,
    rounds: w.rounds,
    step,
    deckOwnerId: deck.ownerId,
    theme: w.round === 1 ? deck.theme : null,
    pivot: step === "pivot" ? deck.pivot : null,
    previous: w.round > 1 ? (deck.slides[w.round - 2] ?? null) : null,
    genre,
    endsAt: state.room.phaseEndsAt,
  };
}

/* ------------------------------------------------------------------ */
/* Transições (alteram o rascunho `s`, que já é uma cópia)              */
/* ------------------------------------------------------------------ */

function maybeStart(s: GameState, now: number): void {
  if (s.room.phase !== "lobby") return;
  const online = connectedIds(s);
  if (online.length < s.room.minPlayers) return;
  if (!online.every((id) => s.room.ready.includes(id))) return;
  // Quem está sem conexão fica de fora da partida.
  for (const p of s.room.players) if (!p.connected) s.room = removePlayer(s.room, p.id);
  s.seats = s.room.players.map((p) => p.id);
  s.room = { ...s.room, ready: [], phase: "genreVote" };
  const options = shuffle(s, GENRES).slice(0, GAME.genreOptions).map(toOption);
  s.votes = {};
  s.room.genreVote = { options, voted: [] };
  s.room.phaseEndsAt = now + s.timings.genreVoteMs;
}

function toRoulette(s: GameState, now: number): void {
  const vote = s.room.genreVote;
  if (!vote) return;
  const counts: Record<string, number> = {};
  for (const o of vote.options) counts[o.id] = 0;
  for (const g of Object.values(s.votes)) counts[g] = (counts[g] ?? 0) + 1;
  const max = Math.max(...Object.values(counts));
  const candidates = max > 0 ? vote.options.filter((o) => counts[o.id] === max) : vote.options;
  const winner = pickOne(s, candidates);
  s.room.roulette = { candidates, winnerId: winner.id, counts };
  s.room.genre = winner;
  s.room.phase = "roulette";
  s.room.phaseEndsAt = now + s.timings.rouletteMs;
}

function startWriting(s: GameState, now: number, fx: Effect[]): void {
  const genre = genreById(s.room.genre?.id ?? "") as Genre;
  const n = s.seats.length;
  const themes = shuffle(s, genre.themes);
  const pivots = shuffle(s, PIVOTS);
  s.decks = s.seats.map((ownerId, i) => ({
    ownerId,
    theme: themes[i % themes.length] as string,
    pivot: pivots[i % pivots.length] as string,
    slides: [],
  }));
  beginRound(s, 1, GAME.rounds, now, fx);
}

function beginRound(s: GameState, round: number, rounds: number, now: number, fx: Effect[]): void {
  s.submissions = {};
  s.room.phase = "writing";
  s.room.writing = { round, rounds, submitted: [], lastCall: false };
  s.room.phaseEndsAt = now + (round === 1 ? s.timings.writingFirstMs : s.timings.writingMs);
  for (const id of connectedIds(s)) fx.push({ type: "task", to: id, task: currentTask(s, id) });
}

const FILLERS: Omit<Slide, "authorId">[] = [
  { title: "Slide misterioso", caption: "O autor sumiu. Improvise do jeito que der!", emoji: "🕵️" },
  { title: "Intervalo para o cafezinho", caption: "Mas a história continua depois dele.", emoji: "☕" },
  { title: "Aqui deveria ter um slide", caption: "Faça de conta que ele era incrível.", emoji: "🫥" },
  { title: "Plot twist!", caption: "Ninguém esperava. Nem o autor.", emoji: "🌪️" },
  { title: "Para ser continuado…", caption: "O Wi-Fi do autor caiu.", emoji: "📶" },
];

/** Slide-curinga para quem não entregou (sorteado de forma estável pelo autor e pelo tamanho do deck). */
function placeholder(authorId: string, salt: number): Slide {
  const f = FILLERS[(authorId.length + salt) % FILLERS.length] as Omit<Slide, "authorId">;
  return { ...f, authorId };
}

function endRound(s: GameState, now: number, fx: Effect[]): void {
  const w = s.room.writing;
  if (!w) return;
  const n = s.seats.length;
  s.seats.forEach((id, a) => {
    const deck = s.decks[deckFor(a, w.round, n)] as Deck;
    deck.slides[w.round - 1] = s.submissions[id] ?? placeholder(id, a + w.round);
  });
  for (const id of s.seats) fx.push({ type: "task", to: id, task: null });
  if (w.round < w.rounds) {
    beginRound(s, w.round + 1, w.rounds, now, fx);
    return;
  }
  s.deckOrder = shuffle(
    s,
    s.seats.map((_, i) => i),
  ).slice(0, GAME.maxPresentations);
  s.room.order = s.deckOrder.map((i) => s.seats[i] as string);
  s.room.writing = null;
  beginIntro(s, 0, now);
}

function beginIntro(s: GameState, index: number, now: number): void {
  const deck = s.decks[s.deckOrder[index] as number] as Deck;
  const others = connectedIds(s).filter((id) => id !== deck.ownerId);
  const assistant = others.length ? pickOne(s, others) : deck.ownerId;
  s.room.phase = "intro";
  s.room.phaseEndsAt = now + s.timings.introMs;
  s.room.presentation = {
    deckIndex: index,
    decks: s.deckOrder.length,
    presenterId: deck.ownerId,
    assistantId: assistant,
    slideIndex: 0,
    slideCount: deck.slides.length,
    slide: null,
    slideMs: s.timings.slideMs,
    slideEndsAt: null,
    canAdvanceAt: null,
    skipVotes: [],
    skipNeeded: 0,
    pinned: null,
  };
  s.room.presentation.skipNeeded = skipNeeded(s);
}

/** Mostra o slide `index` da apresentação em curso e arma o relógio dele. */
function showSlide(s: GameState, index: number, now: number): void {
  const p = s.room.presentation;
  if (!p) return;
  const deck = s.decks[s.deckOrder[p.deckIndex] as number] as Deck;
  const endsAt = now + s.timings.slideMs;
  s.room.phase = "presenting";
  s.room.phaseEndsAt = endsAt;
  s.room.presentation = {
    ...p,
    slideIndex: index,
    slide: deck.slides[index] ?? null,
    slideEndsAt: endsAt,
    canAdvanceAt: now + s.timings.minSlideMs,
    skipVotes: [],
    skipNeeded: skipNeeded(s),
    pinned: null,
  };
}

function startSlides(s: GameState, now: number): void {
  showSlide(s, 0, now);
}

function advanceSlide(s: GameState, now: number): void {
  const p = s.room.presentation;
  if (!p) return;
  const deck = s.decks[s.deckOrder[p.deckIndex] as number] as Deck;
  const next = p.slideIndex + 1;
  if (next < deck.slides.length) {
    showSlide(s, next, now);
    return;
  }
  finishDeck(s, now);
}

/** Quem pode avaliar: todos os conectados, menos quem apresentou. */
function raters(s: GameState): string[] {
  const presenter = s.room.presentation?.presenterId;
  return connectedIds(s).filter((id) => id !== presenter);
}

/** Acabaram os slides: a plateia avalia (se houver plateia) e só depois vem a próxima apresentação. */
function finishDeck(s: GameState, now: number): void {
  const p = s.room.presentation;
  if (!p) return;
  if (!isConnected(s, p.presenterId) || raters(s).length === 0) {
    nextDeckOrEnd(s, now);
    return;
  }
  const deck = s.decks[s.deckOrder[p.deckIndex] as number] as Deck;
  s.room.phase = "rating";
  s.room.phaseEndsAt = now + s.timings.ratingMs;
  s.room.rating = {
    deckIndex: p.deckIndex,
    presenterId: p.presenterId,
    slides: deck.slides,
    pivotSlide: pivotRound(deck.slides.length) - 1,
    pivot: deck.pivot,
    voted: [],
  };
}

function nextDeckOrEnd(s: GameState, now: number): void {
  const p = s.room.presentation;
  if (!p) return;
  s.room.rating = null;
  if (p.deckIndex + 1 < s.deckOrder.length) {
    beginIntro(s, p.deckIndex + 1, now);
    return;
  }
  s.room.results = computeResults(s);
  s.room.phase = "ended";
  s.room.phaseEndsAt = null;
  s.room.presentation = null;
}

function allRated(s: GameState): boolean {
  const r = s.room.rating;
  if (!r) return false;
  const need = raters(s);
  return need.length > 0 && need.every((id) => r.voted.includes(id));
}

/** Prêmios: melhor apresentação (média de estrelas), melhor slide (mais escolhas) e melhor virada (mais "colou"). */
function computeResults(s: GameState): ResultsPublic {
  const ranking = s.deckOrder.map((deckIdx, pos) => {
    const deck = s.decks[deckIdx] as Deck;
    const votes = Object.values(s.ratings[pos] ?? {});
    const total = votes.reduce((n, v) => n + v.stars, 0);
    return { presenterId: deck.ownerId, deckIndex: pos, avg: votes.length ? Math.round((total / votes.length) * 100) / 100 : 0, votes: votes.length };
  });
  ranking.sort((a, b) => b.avg - a.avg || b.votes - a.votes || a.deckIndex - b.deckIndex);

  let bestSlide: ResultsPublic["bestSlide"] = null;
  let bestPivot: ResultsPublic["bestPivot"] = null;
  s.deckOrder.forEach((deckIdx, pos) => {
    const deck = s.decks[deckIdx] as Deck;
    const votes = Object.values(s.ratings[pos] ?? {});
    const pivotAt = pivotRound(deck.slides.length) - 1;
    deck.slides.forEach((slide, i) => {
      const picks = votes.filter((v) => v.bestSlide === i).length;
      if (picks > 0 && (!bestSlide || picks > bestSlide.picks)) bestSlide = { slide, ownerId: deck.ownerId, picks };
    });
    const yes = votes.filter((v) => v.pivotOk === true).length;
    const pivotSlide = deck.slides[pivotAt];
    if (yes > 0 && pivotSlide && (!bestPivot || yes > bestPivot.yes)) bestPivot = { slide: pivotSlide, ownerId: deck.ownerId, destination: deck.pivot, yes };
  });

  const chains = s.deckOrder.map((deckIdx) => {
    const deck = s.decks[deckIdx] as Deck;
    return { ownerId: deck.ownerId, theme: deck.theme, pivot: deck.pivot, pivotSlide: pivotRound(deck.slides.length) - 1, slides: deck.slides };
  });
  return { ranking, bestSlide, bestPivot, chains };
}

function backToLobby(s: GameState): void {
  s.room = {
    ...s.room,
    phase: "lobby",
    ready: [],
    phaseEndsAt: null,
    genreVote: null,
    roulette: null,
    genre: null,
    writing: null,
    order: [],
    presentation: null,
    feed: [],
    rating: null,
    results: null,
  };
  s.ratings = {};
  s.votes = {};
  s.seats = [];
  s.decks = [];
  s.submissions = {};
  s.deckOrder = [];
}

function cleanText(raw: unknown, max: number): string {
  return maskBadWords(
    (typeof raw === "string" ? raw : "")
      .replace(/[\u0000-\u001f\u007f]/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, max)
      .trim(),
  );
}

function cleanEmoji(raw: unknown): string {
  const text = typeof raw === "string" ? raw.trim() : "";
  return text ? Array.from(text).slice(0, 4).join("") : "✨";
}

/** Atualiza o que muda quando alguém cai ou volta durante a partida. */
function refreshAfterPresenceChange(s: GameState, now: number, fx: Effect[]): void {
  switch (s.room.phase) {
    case "lobby":
      maybeStart(s, now);
      break;
    case "genreVote":
      if (allVoted(s)) toRoulette(s, now);
      break;
    case "writing":
      if (allSubmitted(s)) endRound(s, now, fx);
      break;
    case "presenting":
    case "intro": {
      const p = s.room.presentation;
      if (!p) break;
      s.room.presentation = { ...p, skipNeeded: skipNeeded(s) };
      if (s.room.phase === "presenting" && p.skipVotes.length >= skipNeeded(s)) advanceSlide(s, now);
      break;
    }
    case "rating":
      if (allRated(s)) nextDeckOrEnd(s, now);
      else if (raters(s).length === 0) nextDeckOrEnd(s, now);
      break;
    default:
      break;
  }
}

/** Quando a maioria já entregou, o resto tem só mais alguns segundos (ninguém espera o mais lento). */
function maybeLastCall(s: GameState, now: number): void {
  const w = s.room.writing;
  if (!w || w.lastCall || s.room.phaseEndsAt === null) return;
  const online = connectedIds(s).length;
  const done = Object.keys(s.submissions).length;
  if (online < 3 || done < Math.ceil(online * GAME.lastCallShare)) return;
  s.room.writing = { ...w, lastCall: true };
  s.room.phaseEndsAt = Math.min(s.room.phaseEndsAt, now + s.timings.lastCallMs);
}

const allVoted = (s: GameState): boolean => connectedIds(s).every((id) => id in s.votes);
const allSubmitted = (s: GameState): boolean => connectedIds(s).every((id) => id in s.submissions);

/* ------------------------------------------------------------------ */
/* apply / tick                                                         */
/* ------------------------------------------------------------------ */

/* ------------------------------------------------------------------ */
/* Chat da live, espectadores fantasmas e caos                          */
/* ------------------------------------------------------------------ */

const GHOSTS: { name: string; avatar: string }[] = [
  { name: "Tia do Zap", avatar: "👵" },
  { name: "Fantasma do Fundão", avatar: "👻" },
  { name: "Cunhado Palpiteiro", avatar: "🧔" },
  { name: "Crítico Chato", avatar: "🧐" },
  { name: "Pipoca Premium", avatar: "🍿" },
  { name: "Vizinho Curioso", avatar: "🪟" },
  { name: "Estagiário Atento", avatar: "📝" },
  { name: "Gato Moderador", avatar: "🐈" },
];

function pushFeed(s: GameState, kind: FeedKind, name: string, avatar: string, text: string, now: number): void {
  const item: FeedItem = { id: ++s.feedSeq, kind, name, avatar, text, at: now };
  s.room.feed = [...s.room.feed, item].slice(-CHAT.feedSize);
}

function chatOpen(s: GameState): boolean {
  return s.room.phase === "presenting" || s.room.phase === "intro" || s.room.phase === "rating";
}

/** Pergunta/provocação do gênero, com o título do slide da vez no lugar de `{slide}`. */
function genrePrompt(s: GameState, avoidRepeat: boolean): string | null {
  const genre = s.room.genre ? genreById(s.room.genre.id) : undefined;
  if (!genre || genre.prompts.length === 0) return null;
  const slide = s.room.presentation?.slide?.title ?? "isso";
  let pool = genre.prompts.map((_, i) => i);
  if (avoidRepeat) {
    const fresh = pool.filter((i) => !s.ghostUsed.includes(i));
    if (fresh.length === 0) s.ghostUsed = [];
    else pool = fresh;
  }
  const idx = pickOne(s, pool);
  if (avoidRepeat) s.ghostUsed.push(idx);
  return (genre.prompts[idx] as string).replaceAll("{slide}", slide);
}

/** Espectador fantasma: quando o chat esfria, solta uma provocação do gênero para ajudar o apresentador. */
function ghostDue(s: GameState, now: number): boolean {
  const p = s.room.presentation;
  if (s.room.phase !== "presenting" || !p?.slide) return false;
  const shownAt = (p.slideEndsAt ?? now) - s.timings.slideMs;
  const quietSince = Math.max(s.lastChatAt, s.lastGhostAt, shownAt);
  return now - quietSince >= s.timings.ghostColdMs;
}

function ghostSpeak(s: GameState, now: number): void {
  const text = genrePrompt(s, true);
  s.lastGhostAt = now;
  if (!text) return;
  const g = pickOne(s, GHOSTS);
  pushFeed(s, "ghost", g.name, g.avatar, text, now);
}

function who(s: GameState, id: string) {
  return s.room.players.find((p) => p.id === id);
}

function fail(state: GameState, code: ErrorCode, message: string): Result {
  return { state, effects: [], error: { code, message } };
}

export function apply(state: GameState, action: Action, now: number): Result {
  const s = structuredClone(state);
  const fx: Effect[] = [];
  const phase = s.room.phase;

  switch (action.type) {
    case "join": {
      const r = addPlayer(s.room, { id: action.playerId, nickname: action.nickname, avatar: action.avatar });
      if (!r.ok) return fail(state, r.code, r.message);
      s.room = r.state;
      break;
    }
    case "leave": {
      if (phase === "lobby") {
        s.room = removePlayer(s.room, action.playerId);
        maybeStart(s, now);
      } else {
        s.room = setPlayerConnected(s.room, action.playerId, false);
        s.downSince[action.playerId] = now;
        refreshAfterPresenceChange(s, now, fx);
      }
      break;
    }
    case "disconnect": {
      s.room = setPlayerConnected(s.room, action.playerId, false);
      s.downSince[action.playerId] = now;
      refreshAfterPresenceChange(s, now, fx);
      break;
    }
    case "reconnect": {
      s.room = setPlayerConnected(s.room, action.playerId, true);
      delete s.downSince[action.playerId];
      fx.push({ type: "task", to: action.playerId, task: currentTask(s, action.playerId) });
      refreshAfterPresenceChange(s, now, fx);
      break;
    }
    case "tv":
      s.room = setTvConnected(s.room, action.connected);
      break;

    case "ready": {
      if (phase !== "lobby") return fail(state, "not_allowed", "A partida já começou.");
      if (!s.room.players.some((p) => p.id === action.playerId)) return fail(state, "not_allowed", "Você não está na sala.");
      const without = s.room.ready.filter((id) => id !== action.playerId);
      s.room = { ...s.room, ready: action.ready ? [...without, action.playerId] : without };
      maybeStart(s, now);
      break;
    }

    case "vote": {
      const vote = s.room.genreVote;
      if (phase !== "genreVote" || !vote) return fail(state, "not_allowed", "Não é hora de votar.");
      if (!s.seats.includes(action.playerId)) return fail(state, "not_allowed", "Você não está na partida.");
      if (!vote.options.some((o) => o.id === action.genreId)) return fail(state, "bad_request", "Esse gênero não está na votação.");
      s.votes[action.playerId] = action.genreId;
      s.room.genreVote = { ...vote, voted: Object.keys(s.votes) };
      if (allVoted(s)) toRoulette(s, now);
      break;
    }

    case "submit": {
      if (phase !== "writing") return fail(state, "not_allowed", "Não é hora de escrever slides.");
      if (!s.seats.includes(action.playerId)) return fail(state, "not_allowed", "Você não está na partida.");
      if (s.submissions[action.playerId]) return fail(state, "not_allowed", "Você já entregou este slide.");
      const title = cleanText(action.title, SLIDE_LIMITS.title);
      if (!title) return fail(state, "bad_request", "Escreva um título para o slide.");
      s.submissions[action.playerId] = {
        title,
        caption: cleanText(action.caption, SLIDE_LIMITS.caption),
        emoji: cleanEmoji(action.emoji),
        authorId: action.playerId,
      };
      if (s.room.writing) s.room.writing = { ...s.room.writing, submitted: Object.keys(s.submissions) };
      fx.push({ type: "task", to: action.playerId, task: null });
      if (allSubmitted(s)) endRound(s, now, fx);
      else maybeLastCall(s, now);
      break;
    }

    case "next": {
      const p = s.room.presentation;
      if (phase !== "presenting" || !p) return fail(state, "not_allowed", "Não há slide para passar agora.");
      if (action.playerId !== p.assistantId) return fail(state, "not_allowed", "Só o assistente passa os slides.");
      if (p.canAdvanceAt !== null && now < p.canAdvanceAt) return fail(state, "not_allowed", "Calma, deixe o slide aparecer um pouco.");
      advanceSlide(s, now);
      break;
    }

    case "skip": {
      const p = s.room.presentation;
      if (phase !== "presenting" || !p) return fail(state, "not_allowed", "Não há slide para pular agora.");
      if (action.playerId === p.presenterId) return fail(state, "not_allowed", "Quem apresenta não vota para pular.");
      if (!isConnected(s, action.playerId)) return fail(state, "not_allowed", "Você não está na partida.");
      if (p.canAdvanceAt !== null && now < p.canAdvanceAt) return fail(state, "not_allowed", "Calma, deixe o slide aparecer um pouco.");
      if (!p.skipVotes.includes(action.playerId)) {
        s.room.presentation = { ...p, skipVotes: [...p.skipVotes, action.playerId], skipNeeded: skipNeeded(s) };
        if (s.room.presentation.skipVotes.length >= s.room.presentation.skipNeeded) advanceSlide(s, now);
      }
      break;
    }

    case "rate": {
      const r = s.room.rating;
      if (phase !== "rating" || !r) return fail(state, "not_allowed", "Não há apresentação para avaliar agora.");
      if (action.playerId === r.presenterId) return fail(state, "not_allowed", "Quem apresentou não se avalia.");
      if (!isConnected(s, action.playerId)) return fail(state, "not_allowed", "Você não está na partida.");
      const stars = Number(action.stars);
      if (!Number.isInteger(stars) || stars < RATING.minStars || stars > RATING.maxStars) return fail(state, "bad_request", "Escolha de 1 a 5 estrelas.");
      const best = action.bestSlide === null || action.bestSlide === undefined ? null : Number(action.bestSlide);
      if (best !== null && (!Number.isInteger(best) || best < 0 || best >= r.slides.length)) return fail(state, "bad_request", "Slide inválido.");
      const pivotOk = typeof action.pivotOk === "boolean" ? action.pivotOk : null;
      (s.ratings[r.deckIndex] ??= {})[action.playerId] = { stars, bestSlide: best, pivotOk };
      if (!r.voted.includes(action.playerId)) s.room.rating = { ...r, voted: [...r.voted, action.playerId] };
      if (allRated(s)) nextDeckOrEnd(s, now);
      break;
    }

    case "chat":
    case "react": {
      const me = who(s, action.playerId);
      if (!me || !me.connected || !chatOpen(s)) return fail(state, "not_allowed", "O chat abre durante as apresentações.");
      const last = s.chatAt[action.playerId] ?? 0;
      if (now - last < s.timings.chatGapMs) return fail(state, "not_allowed", "Calma, mais devagar no chat!");
      if (action.type === "chat") {
        const text = cleanText(action.text, CHAT.textMax);
        if (!text) return fail(state, "bad_request", "Escreva alguma coisa.");
        pushFeed(s, "chat", me.nickname, me.avatar, text, now);
      } else {
        const emoji = typeof action.emoji === "string" ? action.emoji : "";
        if (!(CHAT.reactions as readonly string[]).includes(emoji)) return fail(state, "bad_request", "Reação inválida.");
        pushFeed(s, "reaction", me.nickname, me.avatar, emoji, now);
      }
      s.chatAt[action.playerId] = now;
      s.lastChatAt = now;
      break;
    }

    case "chaos": {
      const p = s.room.presentation;
      const me = who(s, action.playerId);
      if (phase !== "presenting" || !p || !me || !me.connected) return fail(state, "not_allowed", "Só dá para causar caos durante a apresentação.");
      if (action.playerId === p.presenterId) return fail(state, "not_allowed", "Caos é coisa da plateia!");
      if (now - (s.chaosAt[action.playerId] ?? -Infinity) < s.timings.chaosCooldownMs) return fail(state, "not_allowed", "Espere um pouquinho para causar mais caos.");
      if (action.kind === "pin") {
        const text = genrePrompt(s, false);
        if (!text) return fail(state, "not_allowed", "Sem pergunta disponível.");
        s.room.presentation = { ...p, pinned: { text, by: me.nickname, until: now + s.timings.pinMs } };
        pushFeed(s, "system", me.nickname, me.avatar, "fixou uma pergunta no alto da TV 📌", now);
      } else if (action.kind === "rain") {
        const emoji = typeof action.emoji === "string" && (CHAT.rain as readonly string[]).includes(action.emoji) ? action.emoji : (pickOne(s, [...CHAT.rain]) as string);
        pushFeed(s, "rain", me.nickname, me.avatar, emoji, now);
      } else if (action.kind === "back") {
        if (p.slideIndex === 0) return fail(state, "not_allowed", "Já é o primeiro slide.");
        pushFeed(s, "system", me.nickname, me.avatar, "voltou o slide! ⏪", now);
        showSlide(s, p.slideIndex - 1, now);
      } else {
        return fail(state, "bad_request", "Ferramenta de caos desconhecida.");
      }
      s.chaosAt[action.playerId] = now;
      s.lastChatAt = now;
      break;
    }

    case "restart": {
      if (phase !== "ended") return fail(state, "not_allowed", "A partida ainda não acabou.");
      backToLobby(s);
      break;
    }
  }
  return { state: s, effects: fx };
}

/** Faz o relógio andar: encerra fases que passaram do prazo. Devolve o mesmo estado se nada mudou. */
export function tick(state: GameState, now: number): Result {
  const r = state.room;
  const due = r.phaseEndsAt !== null && now >= r.phaseEndsAt;
  const p = r.presentation;
  const presenterDown = (r.phase === "presenting" || r.phase === "intro") && p && state.downSince[p.presenterId] !== undefined && now - (state.downSince[p.presenterId] as number) >= state.timings.presenterGraceMs;
  const assistantDown = r.phase === "presenting" && p && !isConnected(state, p.assistantId) && connectedIds(state).some((id) => id !== p.presenterId);
  const pinExpired = !!p?.pinned && now >= p.pinned.until;
  const ghost = !due && !presenterDown && !assistantDown && ghostDue(state, now);
  if (!due && !presenterDown && !assistantDown && !pinExpired && !ghost) return { state, effects: [] };

  const s = structuredClone(state);
  const fx: Effect[] = [];
  if (pinExpired && s.room.presentation) s.room.presentation = { ...s.room.presentation, pinned: null };
  if (ghost) ghostSpeak(s, now);
  if (!due && !presenterDown && !assistantDown) return { state: s, effects: fx };
  if (presenterDown) {
    finishDeck(s, now);
  } else if (assistantDown && p) {
    const others = connectedIds(s).filter((id) => id !== p.presenterId);
    s.room.presentation = { ...p, assistantId: pickOne(s, others) };
  } else {
    switch (s.room.phase) {
      case "genreVote":
        toRoulette(s, now);
        break;
      case "roulette":
        startWriting(s, now, fx);
        break;
      case "writing":
        endRound(s, now, fx);
        break;
      case "intro":
        startSlides(s, now);
        break;
      case "presenting":
        advanceSlide(s, now);
        break;
      case "rating":
        nextDeckOrEnd(s, now);
        break;
      default:
        s.room.phaseEndsAt = null;
    }
  }
  return { state: s, effects: fx };
}
