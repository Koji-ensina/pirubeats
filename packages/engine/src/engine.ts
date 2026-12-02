import {
  DEFAULT_CONFIG,
  RULES,
  type AudioSource,
  type DjPlayCommand,
  type ErrorCode,
  type GameMode,
  type PublicChallenge,
  type PublicRoomState,
  type RevealedCard,
  type RoomConfig,
  type RoundResult,
  type Song,
} from "@cronobeat/shared";
import { matchesAnswer as textMatchesAnswer } from "@cronobeat/text";
import type { MatchesAnswer } from "./answer.js";
import { nextRandom, shuffleInPlace } from "./rng.js";
import type {
  EngineAction,
  EngineEffect,
  EnginePlayer,
  EngineResult,
  GameState,
  RoundState,
} from "./types.js";

export interface EngineOptions {
  /** Comparação de palpites. Padrão: normalização simples + igualdade. */
  matchesAnswer?: MatchesAnswer;
  /** Tempo até trocar o DJ desconectado. Padrão 60 s. */
  djHandoverMs?: number;
  /** Tempo até remover do lobby quem caiu. Padrão 60 s. */
  lobbyDropMs?: number;
}

export interface CreateGameOptions {
  code: string;
  seed: number;
  config?: Partial<RoomConfig>;
}

export const RECONNECT_GRACE_MS = 60_000;

/** Limites aceitos em configure. */
export const CONFIG_LIMITS = {
  targetCards: { min: 2, max: 30 },
  turnSeconds: { min: 5, max: 180 },
  challengeSeconds: { min: 3, max: 60 },
  startingTokens: { min: 0, max: RULES.maxTokens },
} as const;

const MODES: GameMode[] = ["classic", "together", "beforeAfter"];
const MIN_REFERENCE_YEAR = 1950;
const REFERENCE_SPREAD = 15;

/** Lançado por um handler quando a ação é válida mas não muda nada (o estado original é devolvido). */
class NoChange extends Error {}

export class GameError extends Error {
  constructor(
    public code: ErrorCode,
    message: string,
  ) {
    super(message);
  }
}

// ---------------------------------------------------------------- utilidades puras

export function toCard(song: Song): RevealedCard {
  return { songId: song.id, artist: song.artist, title: song.title, year: song.year };
}

/** O slot está certo se ano_anterior <= ano <= ano_seguinte. */
export function isSlotCorrect(timeline: RevealedCard[], slot: number, year: number): boolean {
  if (!Number.isInteger(slot) || slot < 0 || slot > timeline.length) return false;
  const prev = timeline[slot - 1];
  const next = timeline[slot];
  return (prev === undefined || prev.year <= year) && (next === undefined || year <= next.year);
}

/** Posição em que a carta entra (depois das de mesmo ano). */
export function correctInsertIndex(timeline: RevealedCard[], year: number): number {
  let i = 0;
  while (i < timeline.length && (timeline[i] as RevealedCard).year <= year) i++;
  return i;
}

export function insertCard(timeline: RevealedCard[], card: RevealedCard): void {
  timeline.splice(correctInsertIndex(timeline, card.year), 0, card);
}

function canPlayDeezer(song: Song): boolean {
  return song.hasPreview && typeof song.deezerId === "number";
}

function isPlayable(song: Song): boolean {
  return Boolean(song.youtubeId) || canPlayDeezer(song);
}

export function validateConfig(partial: Partial<RoomConfig>, base: RoomConfig): RoomConfig {
  if (partial === null || typeof partial !== "object") throw new GameError("bad_request", "Configuração inválida.");
  const next: RoomConfig = { ...base };
  if (partial.mode !== undefined) {
    if (!MODES.includes(partial.mode)) throw new GameError("bad_request", "Modo desconhecido.");
    next.mode = partial.mode;
  }
  if (partial.deckId !== undefined) {
    if (typeof partial.deckId !== "string" || !/^(?:(?:genre|decade):)?[a-z0-9][a-z0-9_-]{0,63}$/i.test(partial.deckId)) {
      throw new GameError("bad_request", "Baralho inválido.");
    }
    next.deckId = partial.deckId;
  }
  for (const key of ["targetCards", "turnSeconds", "challengeSeconds", "startingTokens"] as const) {
    const value = partial[key];
    if (value === undefined) continue;
    const { min, max } = CONFIG_LIMITS[key];
    if (typeof value !== "number" || !Number.isInteger(value) || value < min || value > max) {
      throw new GameError("bad_request", `${key} deve ser inteiro entre ${min} e ${max}.`);
    }
    next[key] = value;
  }
  return next;
}

// ---------------------------------------------------------------- engine

export interface Engine {
  createGame(options: CreateGameOptions): GameState;
  apply(state: GameState, action: EngineAction, now: number): EngineResult;
  tick(state: GameState, now: number): EngineResult;
  toPublicState(state: GameState): PublicRoomState;
  /** Comando que o DJ deve estar tocando agora (para reenviar ao reconectar). */
  currentPlay(state: GameState): Extract<EngineEffect, { type: "djPlay" }> | undefined;
}

export function createEngine(options: EngineOptions = {}): Engine {
  const matchesAnswer: MatchesAnswer =
    options.matchesAnswer ?? ((guess, target, kind) => textMatchesAnswer(guess, target, { kind }));
  const djHandoverMs = options.djHandoverMs ?? RECONNECT_GRACE_MS;
  const lobbyDropMs = options.lobbyDropMs ?? RECONNECT_GRACE_MS;

  // Contexto mutável de uma única aplicação (sobre uma cópia do estado).
  interface Ctx {
    s: GameState;
    now: number;
    fx: EngineEffect[];
  }

  const player = (s: GameState, id: string): EnginePlayer | undefined => s.players.find((p) => p.id === id);
  const requirePlayer = (s: GameState, id: string): EnginePlayer => {
    const p = player(s, id);
    if (!p) throw new GameError("bad_request", "Jogador desconhecido.");
    return p;
  };
  const requireDj = (s: GameState, id: string) => {
    requirePlayer(s, id);
    if (s.djId !== id) throw new GameError("not_dj", "Só o DJ pode fazer isso.");
  };
  const requirePhase = (s: GameState, ...phases: GameState["phase"][]) => {
    if (!phases.includes(s.phase)) throw new GameError("wrong_phase", "Ação fora de hora.");
  };
  const requireMode = (s: GameState, ...modes: GameMode[]) => {
    if (!modes.includes(s.config.mode)) throw new GameError("wrong_phase", "Ação não existe neste modo.");
  };
  const requireRound = (s: GameState): RoundState => {
    if (!s.round) throw new GameError("wrong_phase", "Sem rodada em andamento.");
    return s.round;
  };
  const random = (s: GameState): number => {
    const r = nextRandom(s.rngSeed);
    s.rngSeed = r.seed;
    return r.value;
  };
  const djConnected = (s: GameState) => {
    const dj = s.djId ? player(s, s.djId) : undefined;
    return Boolean(dj?.connected);
  };
  const isPaused = (s: GameState) => s.pausedRemainingMs !== undefined;
  const isTimedPhase = (s: GameState) => s.phase === "turn" || s.phase === "challenge" || s.phase === "reveal";

  /** Inicia o cronômetro da fase (ou guarda o restante se estiver pausado). */
  const setTimer = (c: Ctx, ms: number) => {
    if (isPaused(c.s) || (isTimedPhase(c.s) && !djConnected(c.s))) {
      c.s.phaseEndsAt = undefined;
      c.s.pausedRemainingMs = ms;
    } else {
      c.s.phaseEndsAt = c.now + ms;
      c.s.pausedRemainingMs = undefined;
    }
  };

  const pause = (c: Ctx) => {
    if (isPaused(c.s) || c.s.phaseEndsAt === undefined) return;
    c.s.pausedRemainingMs = Math.max(0, c.s.phaseEndsAt - c.now);
    c.s.phaseEndsAt = undefined;
  };

  const resume = (c: Ctx) => {
    if (!isPaused(c.s)) return;
    c.s.phaseEndsAt = c.now + (c.s.pausedRemainingMs ?? 0);
    c.s.pausedRemainingMs = undefined;
  };

  const ranking = (s: GameState, candidates: EnginePlayer[]): EnginePlayer[] => {
    const order = (id: string) => {
      const i = s.turnOrder.indexOf(id);
      return i === -1 ? Number.MAX_SAFE_INTEGER : i;
    };
    return [...candidates].sort(
      (a, b) => b.timeline.length - a.timeline.length || b.tokens - a.tokens || order(a.id) - order(b.id),
    );
  };

  const stopMusic = (c: Ctx) => {
    if (c.s.djId && c.s.round && djConnected(c.s)) c.fx.push({ type: "djStop", to: c.s.djId, round: c.s.round.number });
  };

  const endGame = (c: Ctx, reason: GameState["endReason"], candidates?: EnginePlayer[]) => {
    stopMusic(c);
    const pool = candidates && candidates.length > 0 ? candidates : c.s.players;
    c.s.winnerId = ranking(c.s, pool)[0]?.id;
    c.s.endReason = reason;
    c.s.phase = "ended";
    c.s.phaseEndsAt = undefined;
    c.s.pausedRemainingMs = undefined;
  };

  const buildPlay = (s: GameState, round: RoundState, withTitle: boolean) => {
    const command: DjPlayCommand = { round: round.number, source: round.source };
    if (round.source === "youtube") {
      command.youtubeId = round.song.youtubeId;
      if (round.song.youtubeAltId) command.youtubeAltId = round.song.youtubeAltId;
      if (round.song.startSeconds !== undefined) command.startSeconds = round.song.startSeconds;
      if (withTitle) command.nowPlaying = { artist: round.song.artist, title: round.song.title };
    }
    const effect: Extract<EngineEffect, { type: "djPlay" }> = {
      type: "djPlay",
      to: s.djId as string,
      playSeq: round.playSeq,
      command,
    };
    if (round.source === "deezer") effect.deezerId = round.song.deezerId;
    return effect;
  };

  /** Manda o comando de tocar ao DJ (se conectado). nowPlaying só se a fonte for YouTube. */
  const emitPlay = (c: Ctx) => {
    const round = c.s.round;
    if (!round || !c.s.djId || !djConnected(c.s)) return;
    if (c.s.phase !== "turn" && c.s.phase !== "challenge") return;
    // O jogador da vez nunca pode ver o título da própria carta.
    const withTitle = round.source === "youtube" && round.activePlayerId !== c.s.djId;
    if (withTitle && !round.titleSeenBy.includes(c.s.djId)) round.titleSeenBy.push(c.s.djId);
    c.fx.push(buildPlay(c.s, round, withTitle));
  };

  const sourceFor = (s: GameState, activeId: string | undefined, song: Song): AudioSource => {
    if (s.config.mode !== "classic") return "deezer";
    if (activeId !== undefined && activeId === s.djId) return "deezer";
    return song.youtubeId ? "youtube" : "deezer";
  };

  const drawSong = (s: GameState, activeId: string | undefined): Song | undefined => {
    const needsDeezer = s.config.mode !== "classic" || (activeId !== undefined && activeId === s.djId);
    const idx = s.deck.findIndex((song) => (needsDeezer ? canPlayDeezer(song) : isPlayable(song)));
    if (idx === -1) return undefined;
    return s.deck.splice(idx, 1)[0];
  };

  const pickReferenceYear = (s: GameState, year: number, now: number): number => {
    const currentYear = new Date(now).getUTCFullYear();
    const candidates: number[] = [];
    for (let y = year - REFERENCE_SPREAD; y <= year + REFERENCE_SPREAD; y++) {
      if (y !== year && y >= MIN_REFERENCE_YEAR && y <= currentYear) candidates.push(y);
    }
    if (candidates.length === 0) {
      // Música fora da faixa 1950..hoje: relaxa o piso de 1950.
      for (let y = year - REFERENCE_SPREAD; y <= year + REFERENCE_SPREAD; y++) {
        if (y !== year && y <= currentYear) candidates.push(y);
      }
    }
    if (candidates.length === 0) return year - 1;
    return candidates[Math.floor(random(s) * candidates.length)] as number;
  };

  /** Coloca uma música nova na rodada atual (início, skip, skipBroken, sem prévia). */
  const loadSong = (c: Ctx): boolean => {
    const round = c.s.round as RoundState;
    const song = drawSong(c.s, round.activePlayerId);
    if (!song) {
      endGame(c, "deckExhausted");
      return false;
    }
    c.s.playSeq += 1;
    round.song = song;
    round.source = sourceFor(c.s, round.activePlayerId, song);
    round.playSeq = c.s.playSeq;
    round.titleSeenBy = [];
    round.guesses = [];
    round.placements = [];
    round.answers = [];
    round.referenceYear = c.s.config.mode === "beforeAfter" ? pickReferenceYear(c.s, song.year, c.now) : undefined;
    c.s.phase = "turn";
    setTimer(c, c.s.config.turnSeconds * 1000);
    emitPlay(c);
    return true;
  };

  const nextActivePlayer = (s: GameState): string | undefined => {
    const order = s.turnOrder;
    if (order.length === 0) return undefined;
    const start = s.lastActiveId ? order.indexOf(s.lastActiveId) + 1 : 0;
    for (let k = 0; k < order.length; k++) {
      const id = order[(start + k) % order.length] as string;
      if (player(s, id)?.connected) return id;
    }
    return undefined;
  };

  const startRound = (c: Ctx) => {
    stopMusic(c);
    let activeId: string | undefined;
    if (c.s.config.mode === "classic") {
      activeId = nextActivePlayer(c.s);
      if (!activeId) {
        // Ninguém conectado: mantém a vez com quem vier depois, a rodada fica parada até alguém voltar.
        activeId = c.s.turnOrder[(c.s.lastActiveId ? c.s.turnOrder.indexOf(c.s.lastActiveId) + 1 : 0) % c.s.turnOrder.length];
      }
      c.s.lastActiveId = activeId;
    }
    c.s.roundNumber += 1;
    c.s.round = {
      number: c.s.roundNumber,
      mode: c.s.config.mode,
      // Preenchidos por loadSong.
      song: undefined as unknown as Song,
      source: "deezer",
      playSeq: 0,
      titleSeenBy: [],
      activePlayerId: activeId,
      challenges: [],
      placements: [],
      answers: [],
      guesses: [],
      spent: {},
    };
    loadSong(c);
  };

  const spend = (round: RoundState, p: EnginePlayer, amount: number) => {
    p.tokens -= amount;
    round.spent[p.id] = (round.spent[p.id] ?? 0) + amount;
  };

  const giveToken = (p: EnginePlayer): boolean => {
    if (p.tokens >= RULES.maxTokens) return false;
    p.tokens += 1;
    return true;
  };

  const guessedRight = (round: RoundState, playerId: string) =>
    round.guesses.some((g) => g.playerId === playerId && g.correct);

  /** Calcula o resultado e entra na fase reveal. */
  const reveal = (c: Ctx) => {
    const s = c.s;
    const round = s.round as RoundState;
    const card = toCard(round.song);
    const results: RoundResult[] = [];
    const resultFor = (id: string): RoundResult => {
      let r = results.find((x) => x.playerId === id);
      if (!r) {
        r = { playerId: id, correct: false, wonCard: false, earnedToken: false, spentTokens: round.spent[id] ?? 0 };
        results.push(r);
      }
      return r;
    };

    if (round.mode === "classic") {
      const active = player(s, round.activePlayerId as string);
      if (active) {
        const r = resultFor(active.id);
        const activeTimeline = [...active.timeline];
        if (round.bought) {
          insertCard(active.timeline, card);
          r.wonCard = true;
        } else if (
          !round.timedOut &&
          round.pendingSlot !== undefined &&
          isSlotCorrect(activeTimeline, round.pendingSlot, card.year)
        ) {
          r.correct = true;
          r.wonCard = true;
          insertCard(active.timeline, card);
        }
        if (guessedRight(round, active.id) && giveToken(active)) r.earnedToken = true;
        let stolen = r.wonCard;
        for (const ch of round.challenges) {
          const cr = resultFor(ch.playerId);
          cr.correct = isSlotCorrect(activeTimeline, ch.slot, card.year);
          const challenger = player(s, ch.playerId);
          if (cr.correct && !stolen && challenger) {
            insertCard(challenger.timeline, card);
            cr.wonCard = true;
            stolen = true;
          }
        }
      }
    } else {
      let firstCorrectRewarded = false;
      const participants = s.players.filter(
        (p) =>
          p.connected ||
          round.placements.some((x) => x.playerId === p.id) ||
          round.answers.some((x) => x.playerId === p.id),
      );
      // Em together, a ordem de chegada define o bônus; processa os posicionamentos primeiro.
      if (round.mode === "together") {
        for (const pl of round.placements) {
          const p = player(s, pl.playerId);
          if (!p) continue;
          const r = resultFor(p.id);
          r.correct = isSlotCorrect(p.timeline, pl.slot, card.year);
          if (r.correct) {
            insertCard(p.timeline, card);
            r.wonCard = true;
            if (!firstCorrectRewarded) {
              firstCorrectRewarded = true;
              if (giveToken(p)) r.earnedToken = true;
            }
          }
        }
      } else {
        const ref = round.referenceYear as number;
        for (const a of round.answers) {
          const p = player(s, a.playerId);
          if (!p) continue;
          const r = resultFor(p.id);
          r.correct = a.answer === "before" ? card.year < ref : card.year > ref;
          if (r.correct) {
            insertCard(p.timeline, card);
            r.wonCard = true;
          }
        }
      }
      for (const p of participants) {
        const r = resultFor(p.id);
        if (guessedRight(round, p.id) && giveToken(p)) r.earnedToken = true;
      }
    }

    round.reveal = { card, results };
    s.phase = "reveal";
    setTimer(c, RULES.revealSeconds * 1000);
  };

  /** Fim da revelação: vencedor ou próxima rodada. */
  const finishReveal = (c: Ctx) => {
    const reached = c.s.players.filter((p) => p.timeline.length >= c.s.config.targetCards);
    if (reached.length > 0) {
      endGame(c, "target", reached);
      return;
    }
    startRound(c);
  };

  const enterChallengeOrReveal = (c: Ctx) => {
    const s = c.s;
    s.phase = "challenge";
    setTimer(c, s.config.challengeSeconds * 1000);
    maybeEndChallenge(c);
  };

  const eligibleChallengers = (s: GameState): EnginePlayer[] => {
    const round = s.round as RoundState;
    return s.players.filter(
      (p) =>
        p.id !== round.activePlayerId &&
        p.connected &&
        p.tokens >= RULES.challengeCost &&
        !round.titleSeenBy.includes(p.id) &&
        !round.challenges.some((ch) => ch.playerId === p.id),
    );
  };

  const maybeEndChallenge = (c: Ctx) => {
    const s = c.s;
    if (s.phase !== "challenge") return;
    const round = s.round as RoundState;
    const active = player(s, round.activePlayerId as string);
    const slotsLeft = (active ? active.timeline.length + 1 : 0) - 1 - round.challenges.length;
    if (eligibleChallengers(s).length === 0 || slotsLeft <= 0) reveal(c);
  };

  const maybeEndSimultaneous = (c: Ctx) => {
    const s = c.s;
    if (s.phase !== "turn" || s.config.mode === "classic") return;
    const round = s.round as RoundState;
    const connected = s.players.filter((p) => p.connected);
    const done = (id: string) =>
      s.config.mode === "together"
        ? round.placements.some((x) => x.playerId === id)
        : round.answers.some((x) => x.playerId === id);
    if (connected.length > 0 && connected.every((p) => done(p.id))) reveal(c);
  };

  const handOverDj = (c: Ctx): boolean => {
    const s = c.s;
    const oldDj = s.djId;
    const order = s.turnOrder.length > 0 ? s.turnOrder : s.players.map((p) => p.id);
    const start = oldDj ? order.indexOf(oldDj) + 1 : 0;
    let newDj: string | undefined;
    for (let k = 0; k < order.length; k++) {
      const id = order[(start + k) % order.length] as string;
      if (id !== oldDj && player(s, id)?.connected) {
        newDj = id;
        break;
      }
    }
    if (!newDj) {
      // Fora da ordem de turnos (ex.: lobby): qualquer conectado.
      newDj = s.players.find((p) => p.id !== oldDj && p.connected)?.id;
    }
    if (!newDj) return false;
    s.djId = newDj;
    s.djDisconnectedAt = undefined;
    resume(c);
    const round = s.round;
    if (round && (s.phase === "turn" || s.phase === "challenge")) {
      if (s.config.mode === "classic" && s.phase === "turn") {
        const active = player(s, round.activePlayerId as string);
        if (!active?.connected) {
          // A vez era de quem caiu: pula sem custo.
          startRound(c);
          return true;
        }
        if (round.activePlayerId === newDj && round.source === "youtube") {
          // O novo DJ é o jogador da vez: precisa de uma música com prévia.
          loadSong(c);
          return true;
        }
      }
      emitPlay(c);
    }
    return true;
  };

  const removePlayer = (c: Ctx, id: string) => {
    const s = c.s;
    s.players = s.players.filter((p) => p.id !== id);
    s.turnOrder = s.turnOrder.filter((x) => x !== id);
    if (s.djId === id) {
      s.djId = undefined;
      const next = s.players.find((p) => p.connected) ?? s.players[0];
      if (next) s.djId = next.id;
      s.djDisconnectedAt = s.djId && !player(s, s.djId)?.connected ? c.now : undefined;
    }
  };

  // ------------------------------------------------------------ ações

  const handlers: {
    [K in EngineAction["type"]]: (c: Ctx, action: Extract<EngineAction, { type: K }>) => void;
  } = {
    join(c, a) {
      const s = c.s;
      if (player(s, a.playerId)) throw new NoChange();
      if (s.players.length >= RULES.maxPlayers) throw new GameError("room_full", "Sala cheia.");
      const nickname = String(a.nickname ?? "").trim().slice(0, 24) || `Jogador ${s.players.length + 1}`;
      const avatar = String(a.avatar ?? "").slice(0, 64);
      const p: EnginePlayer = {
        id: a.playerId,
        nickname,
        avatar,
        connected: true,
        tokens: 0,
        timeline: [],
      };
      s.players.push(p);
      if (!s.djId) s.djId = p.id;
      if (s.phase !== "lobby") {
        // Entrada no meio da partida: recebe carta inicial e fichas como os outros.
        p.tokens = s.config.startingTokens;
        const song = s.deck.shift();
        if (song) p.timeline.push(toCard(song));
        s.turnOrder.push(p.id);
      }
    },

    disconnect(c, a) {
      const s = c.s;
      const p = player(s, a.playerId);
      if (!p || !p.connected) throw new NoChange();
      p.connected = false;
      p.disconnectedAt = c.now;
      if (s.djId === p.id) {
        s.djDisconnectedAt = c.now;
        if (isTimedPhase(s)) pause(c);
      }
      if (s.phase === "challenge") maybeEndChallenge(c);
      else if (s.phase === "turn") maybeEndSimultaneous(c);
    },

    reconnect(c, a) {
      const s = c.s;
      const p = player(s, a.playerId);
      if (!p || p.connected) throw new NoChange();
      p.connected = true;
      p.disconnectedAt = undefined;
      if (s.djId === p.id) {
        s.djDisconnectedAt = undefined;
        resume(c);
        emitPlay(c);
      } else if (!s.djId) {
        s.djId = p.id;
      }
    },

    leave(c, a) {
      const s = c.s;
      const p = player(s, a.playerId);
      if (!p) throw new NoChange();
      if (s.phase === "lobby") {
        removePlayer(c, p.id);
        return;
      }
      if (p.connected) handlers.disconnect(c, { type: "disconnect", playerId: p.id });
      // Saída definitiva do DJ: troca imediata (se houver alguém conectado).
      if (s.djId === p.id) handOverDj(c);
    },

    configure(c, a) {
      requireDj(c.s, a.playerId);
      requirePhase(c.s, "lobby");
      c.s.config = validateConfig(a.config, c.s.config);
    },

    passDj(c, a) {
      const s = c.s;
      requireDj(s, a.playerId);
      requirePhase(s, "lobby");
      const target = player(s, a.to);
      if (!target || a.to === a.playerId) throw new GameError("bad_request", "Escolha outro jogador.");
      if (!target.connected) throw new GameError("bad_request", "Esse jogador está desconectado.");
      s.djId = target.id;
      s.djDisconnectedAt = undefined;
    },

    start(c, a) {
      const s = c.s;
      requireDj(s, a.playerId);
      requirePhase(s, "lobby");
      const connected = s.players.filter((p) => p.connected);
      if (connected.length < RULES.minPlayers) {
        throw new GameError("not_enough_players", `São precisos ao menos ${RULES.minPlayers} jogadores.`);
      }
      if (!Array.isArray(a.songs)) throw new GameError("bad_request", "Baralho inválido.");
      const seen = new Set<string>();
      const deck = a.songs.filter((song) => {
        if (!song || typeof song.id !== "string" || seen.has(song.id)) return false;
        if (typeof song.year !== "number" || !song.artist || !song.title) return false;
        seen.add(song.id);
        return s.config.mode === "classic" ? isPlayable(song) : canPlayDeezer(song);
      });
      if (deck.length < s.players.length + 1) {
        throw new GameError("bad_request", "O baralho tem músicas de menos para esta partida.");
      }
      s.rngSeed = shuffleInPlace(deck, s.rngSeed);
      s.deck = deck;
      s.turnOrder = s.players.map((p) => p.id);
      for (const p of s.players) {
        p.tokens = s.config.startingTokens;
        // Carta inicial: preferir as que não têm prévia (as com prévia valem mais para a vez do DJ).
        let idx = s.deck.findIndex((song) => !canPlayDeezer(song));
        if (idx === -1) idx = 0;
        const song = s.deck.splice(idx, 1)[0] as Song;
        p.timeline = [toCard(song)];
      }
      s.roundNumber = 0;
      s.lastActiveId = undefined;
      s.winnerId = undefined;
      s.endReason = undefined;
      startRound(c);
    },

    place(c, a) {
      const s = c.s;
      requirePhase(s, "turn");
      const round = requireRound(s);
      const p = requirePlayer(s, a.playerId);
      requireMode(s, "classic", "together");
      if (s.config.mode === "classic" && round.activePlayerId !== p.id) {
        throw new GameError("not_your_turn", "Não é a sua vez.");
      }
      if (!Number.isInteger(a.slot) || a.slot < 0 || a.slot > p.timeline.length) {
        throw new GameError("invalid_slot", "Posição inválida.");
      }
      if (s.config.mode === "classic") {
        round.pendingSlot = a.slot;
        enterChallengeOrReveal(c);
      } else {
        if (round.placements.some((x) => x.playerId === p.id)) throw new GameError("already_acted", "Você já posicionou.");
        round.placements.push({ playerId: p.id, slot: a.slot });
        maybeEndSimultaneous(c);
      }
    },

    answerBeforeAfter(c, a) {
      const s = c.s;
      requirePhase(s, "turn");
      requireMode(s, "beforeAfter");
      const round = requireRound(s);
      const p = requirePlayer(s, a.playerId);
      if (a.answer !== "before" && a.answer !== "after") throw new GameError("bad_request", "Resposta inválida.");
      if (round.answers.some((x) => x.playerId === p.id)) throw new GameError("already_acted", "Você já respondeu.");
      round.answers.push({ playerId: p.id, answer: a.answer });
      maybeEndSimultaneous(c);
    },

    guess(c, a) {
      const s = c.s;
      const round = requireRound(s);
      const p = requirePlayer(s, a.playerId);
      if (s.config.mode === "classic") {
        requirePhase(s, "turn", "challenge");
        if (round.activePlayerId !== p.id) throw new GameError("not_your_turn", "Só o jogador da vez pode palpitar.");
      } else {
        requirePhase(s, "turn");
      }
      if (round.titleSeenBy.includes(p.id)) throw new GameError("dj_blocked", "O DJ viu o título nesta rodada.");
      if (round.guesses.some((g) => g.playerId === p.id)) throw new GameError("already_acted", "Você já palpitou.");
      const artist = typeof a.artist === "string" ? a.artist : "";
      const title = typeof a.title === "string" ? a.title : "";
      const correct =
        artist.trim().length > 0 &&
        title.trim().length > 0 &&
        matchesAnswer(artist, round.song.artist, "artist") &&
        matchesAnswer(title, round.song.title, "title");
      round.guesses.push({ playerId: p.id, correct });
      c.fx.push({ type: "guessAck", to: p.id, accepted: correct });
    },

    challenge(c, a) {
      const s = c.s;
      requireMode(s, "classic");
      requirePhase(s, "challenge");
      const round = requireRound(s);
      const p = requirePlayer(s, a.playerId);
      if (p.id === round.activePlayerId) throw new GameError("not_your_turn", "Você não pode desafiar a si mesmo.");
      if (round.titleSeenBy.includes(p.id)) throw new GameError("dj_blocked", "O DJ viu o título nesta rodada.");
      if (round.challenges.some((ch) => ch.playerId === p.id)) throw new GameError("already_acted", "Você já desafiou.");
      const active = requirePlayer(s, round.activePlayerId as string);
      if (
        !Number.isInteger(a.slot) ||
        a.slot < 0 ||
        a.slot > active.timeline.length ||
        a.slot === round.pendingSlot ||
        round.challenges.some((ch) => ch.slot === a.slot)
      ) {
        throw new GameError("invalid_slot", "Posição inválida ou já escolhida.");
      }
      if (p.tokens < RULES.challengeCost) throw new GameError("not_enough_tokens", "Fichas insuficientes.");
      spend(round, p, RULES.challengeCost);
      round.challenges.push({ playerId: p.id, slot: a.slot });
      maybeEndChallenge(c);
    },

    skip(c, a) {
      const s = c.s;
      requireMode(s, "classic");
      requirePhase(s, "turn");
      const round = requireRound(s);
      const p = requirePlayer(s, a.playerId);
      if (round.activePlayerId !== p.id) throw new GameError("not_your_turn", "Não é a sua vez.");
      if (p.tokens < RULES.skipCost) throw new GameError("not_enough_tokens", "Fichas insuficientes.");
      spend(round, p, RULES.skipCost);
      loadSong(c);
    },

    buy(c, a) {
      const s = c.s;
      requireMode(s, "classic");
      requirePhase(s, "turn");
      const round = requireRound(s);
      const p = requirePlayer(s, a.playerId);
      if (round.activePlayerId !== p.id) throw new GameError("not_your_turn", "Não é a sua vez.");
      if (p.tokens < RULES.buyCost) throw new GameError("not_enough_tokens", "Fichas insuficientes.");
      spend(round, p, RULES.buyCost);
      round.bought = true;
      reveal(c);
    },

    next(c, a) {
      requireDj(c.s, a.playerId);
      requirePhase(c.s, "reveal");
      finishReveal(c);
    },

    skipBroken(c, a) {
      requireDj(c.s, a.playerId);
      requirePhase(c.s, "turn");
      requireRound(c.s);
      loadSong(c);
    },

    playback(c, a) {
      requireDj(c.s, a.playerId);
      c.fx.push({ type: "playback", playerId: a.playerId, status: String(a.status) });
    },

    reportYear(c, a) {
      const s = c.s;
      requirePlayer(s, a.playerId);
      if (typeof a.songId !== "string") throw new GameError("bad_request", "Música inválida.");
      // Só cartas já reveladas podem ser denunciadas (não dá para sondar a carta em jogo).
      const visible = [
        ...s.players.flatMap((p) => p.timeline),
        ...(s.phase === "reveal" || s.phase === "ended" ? (s.round?.reveal ? [s.round.reveal.card] : []) : []),
      ];
      const card = visible.find((x) => x.songId === a.songId);
      if (!card) throw new GameError("bad_request", "Essa carta não está revelada.");
      const note = typeof a.note === "string" ? a.note.slice(0, 500) : undefined;
      c.fx.push({ type: "yearReport", playerId: a.playerId, songId: a.songId, note, card });
    },

    rematch(c, a) {
      const s = c.s;
      requireDj(s, a.playerId);
      requirePhase(s, "ended");
      s.players = s.players.filter((p) => p.connected);
      for (const p of s.players) {
        p.tokens = 0;
        p.timeline = [];
      }
      s.phase = "lobby";
      s.deck = [];
      s.round = undefined;
      s.roundNumber = 0;
      s.turnOrder = [];
      s.lastActiveId = undefined;
      s.phaseEndsAt = undefined;
      s.pausedRemainingMs = undefined;
      s.winnerId = undefined;
      s.endReason = undefined;
    },

    mediaUnavailable(c, a) {
      const s = c.s;
      // Só na fase turn; na challenge a posição já foi escolhida e a rodada segue sem som.
      if (s.phase !== "turn" || !s.round || s.round.playSeq !== a.playSeq) throw new NoChange();
      loadSong(c);
    },
  };

  const run = (state: GameState, now: number, fn: (c: Ctx) => void, errorTo?: string): EngineResult => {
    const c: Ctx = { s: structuredClone(state), now, fx: [] };
    try {
      fn(c);
    } catch (err) {
      if (err instanceof NoChange) return { state, effects: [] };
      if (err instanceof GameError) {
        return {
          state,
          effects: errorTo ? [{ type: "error", to: errorTo, code: err.code, message: err.message }] : [],
        };
      }
      throw err;
    }
    return { state: c.s, effects: c.fx };
  };

  const engine: Engine = {
    createGame({ code, seed, config }) {
      return {
        code,
        phase: "lobby",
        config: validateConfig(config ?? {}, DEFAULT_CONFIG),
        players: [],
        turnOrder: [],
        deck: [],
        roundNumber: 0,
        rngSeed: seed >>> 0,
        playSeq: 0,
      };
    },

    apply(state, action, now) {
      const actor = "playerId" in action ? action.playerId : undefined;
      // Ações que não mudam o estado devolvem o mesmo objeto (o servidor pula o broadcast).
      const result = run(
        state,
        now,
        (c) => {
          const handler = handlers[action.type] as ((c: Ctx, a: EngineAction) => void) | undefined;
          if (!handler) throw new GameError("bad_request", "Ação desconhecida.");
          handler(c, action);
        },
        actor,
      );
      if (action.type === "playback" || action.type === "reportYear") {
        return { state, effects: result.effects };
      }
      return result;
    },

    tick(state, now) {
      // Evita clonar quando nada vai acontecer.
      // Só tenta trocar o DJ se houver alguém conectado para assumir.
      const djDue =
        state.djDisconnectedAt !== undefined &&
        now - state.djDisconnectedAt >= djHandoverMs &&
        state.players.some((p) => p.connected && p.id !== state.djId);
      const lobbyDue =
        state.phase === "lobby" &&
        state.players.some((p) => !p.connected && p.disconnectedAt !== undefined && now - p.disconnectedAt >= lobbyDropMs);
      const timerDue = state.phaseEndsAt !== undefined && now >= state.phaseEndsAt;
      if (!djDue && !lobbyDue && !timerDue) return { state, effects: [] };

      return run(state, now, (c) => {
        const s = c.s;
        if (lobbyDue) {
          for (const p of [...s.players]) {
            if (!p.connected && p.disconnectedAt !== undefined && now - p.disconnectedAt >= lobbyDropMs) {
              removePlayer(c, p.id);
            }
          }
        }
        if (s.djDisconnectedAt !== undefined && now - s.djDisconnectedAt >= djHandoverMs) {
          handOverDj(c);
        }
        if (s.phaseEndsAt === undefined || now < s.phaseEndsAt) return;
        switch (s.phase) {
          case "turn": {
            const round = s.round as RoundState;
            if (s.config.mode === "classic") {
              const active = player(s, round.activePlayerId as string);
              if (!active?.connected) {
                // Jogador da vez desconectado: a vez é pulada sem custo.
                startRound(c);
              } else {
                round.timedOut = true;
                reveal(c);
              }
            } else {
              reveal(c);
            }
            break;
          }
          case "challenge":
            reveal(c);
            break;
          case "reveal":
            finishReveal(c);
            break;
          default:
            s.phaseEndsAt = undefined;
        }
      });
    },

    toPublicState(s) {
      const round = s.round;
      const inRound = (s.phase === "turn" || s.phase === "challenge" || s.phase === "reveal") && round !== undefined;
      const revealed = s.phase === "reveal" || s.phase === "ended";
      const challenges: PublicChallenge[] =
        inRound && round
          ? round.challenges.map((ch) => (s.phase === "reveal" ? { playerId: ch.playerId, slot: ch.slot } : { playerId: ch.playerId }))
          : [];
      const pub: PublicRoomState = {
        code: s.code,
        phase: s.phase,
        config: { ...s.config },
        players: s.players.map((p) => ({
          id: p.id,
          nickname: p.nickname,
          avatar: p.avatar,
          isDj: p.id === s.djId,
          connected: p.connected,
          tokens: p.tokens,
          timeline: p.timeline.map((card) => ({ ...card })),
        })),
        turnOrder: [...s.turnOrder],
        round: s.roundNumber,
        challenges,
      };
      if (inRound && round) {
        if (round.activePlayerId) pub.activePlayerId = round.activePlayerId;
        pub.audioSource = round.source;
        if (round.referenceYear !== undefined) pub.referenceYear = round.referenceYear;
        if (round.mode === "together") pub.answered = round.placements.map((e) => e.playerId);
        if (round.mode === "beforeAfter") pub.answered = round.answers.map((e) => e.playerId);
        if ((s.phase === "challenge" || s.phase === "reveal") && round.pendingSlot !== undefined) {
          pub.pendingSlot = round.pendingSlot;
        }
      }
      if (s.phaseEndsAt !== undefined) pub.phaseEndsAt = s.phaseEndsAt;
      if (revealed && round?.reveal) {
        pub.reveal = {
          card: { ...round.reveal.card },
          results: round.reveal.results.map((r) => ({ ...r })),
        };
      }
      if (isPaused(s)) pub.paused = true;
      if (s.winnerId) pub.winnerId = s.winnerId;
      if (s.phase === "ended" && s.endReason) pub.endReason = s.endReason;
      return pub;
    },

    currentPlay(s) {
      const round = s.round;
      if (!round || !s.djId || (s.phase !== "turn" && s.phase !== "challenge")) return undefined;
      return buildPlay(s, round, round.titleSeenBy.includes(s.djId));
    },
  };

  return engine;
}

/** Ranking final (para telas de placar/tests). */
export function rankPlayers(state: GameState): string[] {
  const order = (id: string) => state.turnOrder.indexOf(id);
  return [...state.players]
    .sort((a, b) => b.timeline.length - a.timeline.length || b.tokens - a.tokens || order(a.id) - order(b.id))
    .map((p) => p.id);
}
