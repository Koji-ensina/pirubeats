/**
 * Servidor FALSO em memória, só para desenvolver e testar o site (?mock=1).
 * Segue docs/RULES.md de forma simplificada: modos clássico, todos juntos e antes ou depois,
 * com 3 bots que jogam sozinhos. Não é fonte de verdade das regras: o engine real é.
 */
import {
  DEFAULT_CONFIG,
  RULES,
  type ClientMessages,
  type ClientMessageType,
  type ErrorCode,
  type JoinOptions,
  type PublicPlayer,
  type PublicRoomState,
  type RevealedCard,
  type RoomConfig,
  type RoundResult,
} from "@cronobeat/shared";
import { BaseConnection } from "./connection";
import { MOCK_BOTS, MOCK_SONGS, toneDataUri, type MockSong } from "./mockData";

const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const randomCode = () => Array.from({ length: 4 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join("");
const FAST = typeof window !== "undefined" && window.sessionStorage.getItem("cronobeat.mockfast") === "1";
const rnd = (a: number, b: number) => (a + Math.random() * (b - a)) * (FAST ? 0.25 : 1);
const shuffle = <T,>(arr: T[]): T[] => {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j] as T, a[i] as T];
  }
  return a;
};

function correctSlots(timeline: RevealedCard[], year: number): number[] {
  const out: number[] = [];
  for (let slot = 0; slot <= timeline.length; slot++) {
    const prev = timeline[slot - 1]?.year;
    const next = timeline[slot]?.year;
    if ((prev === undefined || prev <= year) && (next === undefined || year <= next)) out.push(slot);
  }
  return out;
}

function insertCard(timeline: RevealedCard[], card: RevealedCard): RevealedCard[] {
  const idx = timeline.findIndex((c) => c.year > card.year);
  const copy = [...timeline];
  copy.splice(idx === -1 ? copy.length : idx, 0, card);
  return copy;
}

interface BotInfo {
  id: string;
}

export class MockConnection extends BaseConnection {
  readonly kind = "mock" as const;
  private humanId = "p1";
  private asDj: boolean;
  private code: string;
  private config: RoomConfig = { ...DEFAULT_CONFIG };
  private players: PublicPlayer[] = [];
  private bots: BotInfo[] = [];
  private phase: PublicRoomState["phase"] = "lobby";
  private round = 0;
  private turnOrder: string[] = [];
  private activeIdx = 0;
  private activePlayerId?: string;
  private phaseEndsAt?: number;
  private pendingSlot?: number;
  private referenceYear?: number;
  private audioSource?: "youtube" | "deezer";
  private reveal?: PublicRoomState["reveal"];
  private winnerId?: string;
  private challenges: { playerId: string; slot: number }[] = [];
  private revealSlots = false;
  private deck: MockSong[] = [];
  private song?: MockSong;
  private placed = new Map<string, number | "before" | "after">();
  private guesses = new Map<string, { artist?: string; title?: string }>();
  private spent = new Map<string, number>();
  private timers = new Set<ReturnType<typeof setTimeout>>();
  private ticker?: ReturnType<typeof setInterval>;
  private tone = "";

  private constructor(options: JoinOptions, code: string, asDj: boolean) {
    super();
    this.code = code;
    this.asDj = asDj;
    const human: PublicPlayer = {
      id: this.humanId,
      nickname: options.nickname,
      avatar: options.avatar,
      isDj: asDj,
      connected: true,
      tokens: 0,
      timeline: [],
    };
    const botPlayers: PublicPlayer[] = MOCK_BOTS.map((b, i) => ({
      id: `b${i + 1}`,
      nickname: b.nickname,
      avatar: b.avatar,
      isDj: !asDj && i === 0,
      connected: true,
      tokens: 0,
      timeline: [],
    }));
    this.bots = botPlayers.map((b) => ({ id: b.id }));
    // Quem cria entra primeiro; quem só entra chega depois dos bots já na sala.
    this.players = asDj ? [human, ...botPlayers.slice(0, 2)] : [...botPlayers, human];
    if (options.config) this.config = { ...this.config, ...options.config };
    if (FAST) this.config.challengeSeconds = 3;
    this.patch({ playerId: this.humanId });
    this.publish();
    this.patch({ status: "open" });
    this.ticker = setInterval(() => this.tick(), 250);
    if (asDj) {
      // Lobby animado: um terceiro bot entra depois.
      this.later(2500, () => {
        if (this.phase !== "lobby" || this.players.some((p) => p.id === "b3")) return;
        this.players.push({ id: "b3", nickname: "Lia", avatar: "🦄", isDj: false, connected: true, tokens: 0, timeline: [] });
        this.publish();
      });
    } else {
      // O DJ bot começa a partida sozinho.
      this.later(5000, () => {
        if (this.phase === "lobby") this.startGame();
      });
    }
  }

  static async create(options: JoinOptions): Promise<MockConnection> {
    return new MockConnection(options, randomCode(), true);
  }

  static async join(code: string, options: JoinOptions): Promise<MockConnection> {
    return new MockConnection(options, code.trim().toUpperCase(), false);
  }

  /* ------------------------- infraestrutura ------------------------- */

  private later(ms: number, fn: () => void): void {
    const t = setTimeout(() => {
      this.timers.delete(t);
      fn();
    }, ms);
    this.timers.add(t);
  }

  private clearTimers(): void {
    this.timers.forEach(clearTimeout);
    this.timers.clear();
  }

  /** Agenda uma ação de bot que só vale se a rodada e a fase continuarem as mesmas. */
  private botLater(ms: number, fn: () => void): void {
    const round = this.round;
    const phase = this.phase;
    this.later(ms, () => {
      if (this.round === round && this.phase === phase) fn();
    });
  }

  private publish(): void {
    const state: PublicRoomState = {
      code: this.code,
      phase: this.phase,
      config: this.config,
      players: this.players.map((p) => ({ ...p, timeline: [...p.timeline] })),
      turnOrder: this.turnOrder,
      activePlayerId: this.config.mode === "classic" ? this.activePlayerId : undefined,
      round: this.round,
      phaseEndsAt: this.phaseEndsAt,
      audioSource: this.audioSource,
      referenceYear: this.referenceYear,
      pendingSlot: this.pendingSlot,
      challenges: this.challenges.map((c) => ({ playerId: c.playerId, slot: this.revealSlots ? c.slot : undefined })),
      reveal: this.reveal,
      winnerId: this.winnerId,
    };
    this.patch({ state, clockOffset: 0 });
  }

  private fail(code: ErrorCode, message: string): void {
    this.patch({ lastError: { code, message, at: Date.now() } });
  }

  private player(id: string): PublicPlayer | undefined {
    return this.players.find((p) => p.id === id);
  }

  private tick(): void {
    if (this.phaseEndsAt === undefined || Date.now() < this.phaseEndsAt) return;
    if (this.phase === "turn") this.onTurnTimeout();
    else if (this.phase === "challenge") this.resolveRound();
    else if (this.phase === "reveal") this.advance();
  }

  /* ------------------------- mensagens do cliente ------------------------- */

  send<T extends ClientMessageType>(type: T, body: ClientMessages[T]): void {
    // Pequeno atraso, como numa rede real.
    this.later(60, () => this.handle(type, body as never));
  }

  private handle(type: ClientMessageType, body: Record<string, unknown>): void {
    const me = this.humanId;
    const isDj = this.player(me)?.isDj === true;
    switch (type) {
      case "configure":
        if (!isDj) return this.fail("not_dj", "Só o DJ muda a configuração.");
        if (this.phase !== "lobby") return this.fail("wrong_phase", "A partida já começou.");
        this.config = { ...this.config, ...(body as Partial<RoomConfig>) };
        return this.publish();
      case "passDj": {
        if (!isDj) return this.fail("not_dj", "Só o DJ pode passar o posto.");
        if (this.phase !== "lobby") return this.fail("wrong_phase", "A partida já começou.");
        const to = this.player(String(body.to ?? ""));
        if (!to || to.id === me) return this.fail("bad_request", "Escolha outro jogador.");
        for (const p of this.players) p.isDj = p.id === to.id;
        return this.publish();
      }
      case "start":
        if (!isDj) return this.fail("not_dj", "Só o DJ começa a partida.");
        if (this.phase !== "lobby") return this.fail("wrong_phase", "A partida já começou.");
        if (this.players.length < RULES.minPlayers) return this.fail("not_enough_players", "Chame mais gente.");
        return this.startGame();
      case "place":
        return this.onPlace(me, (body as ClientMessages["place"]).slot);
      case "answerBeforeAfter":
        return this.onAnswer(me, (body as ClientMessages["answerBeforeAfter"]).answer);
      case "guess":
        return this.onGuess(me, body as ClientMessages["guess"]);
      case "challenge":
        return this.onChallenge(me, (body as ClientMessages["challenge"]).slot);
      case "skip":
        return this.onSkip(me);
      case "buy":
        return this.onBuy(me);
      case "next":
        if (!isDj) return this.fail("not_dj", "Só o DJ avança.");
        if (this.phase !== "reveal") return this.fail("wrong_phase", "Ainda não é a revelação.");
        return this.advance();
      case "skipBroken":
        if (!isDj) return this.fail("not_dj", "Só o DJ pode fazer isso.");
        if (this.phase !== "turn") return this.fail("wrong_phase", "Só durante a jogada.");
        this.pickSong();
        this.phaseEndsAt = Date.now() + this.config.turnSeconds * 1000;
        this.publish();
        return this.sendDjPlay();
      case "playback":
        return;
      case "reportYear":
        console.info("[mock] reportYear", body);
        return;
      case "rematch":
        if (!isDj) return this.fail("not_dj", "Só o DJ reinicia.");
        return this.rematch();
    }
  }

  /* ------------------------- fluxo da partida ------------------------- */

  private startGame(): void {
    this.deck = shuffle(MOCK_SONGS);
    this.winnerId = undefined;
    this.turnOrder = this.players.map((p) => p.id);
    for (const p of this.players) {
      const song = this.deck.pop() as MockSong;
      p.timeline = [{ songId: song.id, artist: song.artist, title: song.title, year: song.year }];
      p.tokens = this.config.startingTokens;
    }
    this.round = 0;
    this.activeIdx = -1;
    this.nextRound();
  }

  private rematch(): void {
    this.clearTimers();
    this.phase = "lobby";
    this.round = 0;
    this.reveal = undefined;
    this.winnerId = undefined;
    this.phaseEndsAt = undefined;
    this.activePlayerId = undefined;
    this.pendingSlot = undefined;
    this.referenceYear = undefined;
    this.audioSource = undefined;
    this.challenges = [];
    for (const p of this.players) {
      p.timeline = [];
      p.tokens = 0;
    }
    this.publish();
    this.emit("djStop", { round: 0 });
  }

  private pickSong(): void {
    if (this.deck.length === 0) this.deck = shuffle(MOCK_SONGS);
    this.song = this.deck.pop() as MockSong;
    this.spent.clear();
    if (this.config.mode === "classic") {
      const activeIsDj = this.player(this.activePlayerId ?? "")?.isDj === true;
      // ?yt=1 força músicas do YouTube nas vezes dos outros (para testar o painel do DJ)
      if (!activeIsDj && window.sessionStorage.getItem("cronobeat.mockyt") === "1") {
        this.song = MOCK_SONGS.find((m) => m.youtubeId) ?? this.song;
      }
      this.audioSource = this.song.youtubeId && !activeIsDj ? "youtube" : "deezer";
    } else {
      this.audioSource = "deezer";
    }
    if (this.config.mode === "beforeAfter") {
      let ref = this.song.year;
      for (let i = 0; i < 20 && ref === this.song.year; i++) {
        ref = Math.max(1950, Math.min(2025, this.song.year + Math.round(rnd(-15, 15))));
      }
      this.referenceYear = ref === this.song.year ? this.song.year + 3 : ref;
    } else {
      this.referenceYear = undefined;
    }
  }

  private nextRound(): void {
    this.clearTimers();
    this.round += 1;
    this.phase = "turn";
    this.reveal = undefined;
    this.pendingSlot = undefined;
    this.challenges = [];
    this.revealSlots = false;
    this.placed.clear();
    this.guesses.clear();
    // próximo jogador conectado
    if (this.config.mode === "classic") {
      this.activeIdx = (this.activeIdx + 1) % this.turnOrder.length;
      this.activePlayerId = this.turnOrder[this.activeIdx];
    } else {
      this.activePlayerId = undefined;
    }
    this.pickSong();
    this.phaseEndsAt = Date.now() + this.config.turnSeconds * 1000;
    this.publish();
    this.sendDjPlay();
    this.scheduleBotsForTurn();
  }

  private sendDjPlay(): void {
    const song = this.song;
    if (!song || !this.player(this.humanId)?.isDj) return;
    if (this.audioSource === "youtube" && song.youtubeId) {
      this.emit("djPlay", {
        round: this.round,
        source: "youtube",
        youtubeId: song.youtubeId,
        startSeconds: 42,
        nowPlaying: { artist: song.artist, title: song.title },
      });
    } else {
      if (!this.tone) this.tone = toneDataUri();
      this.emit("djPlay", { round: this.round, source: "deezer", previewUrl: this.tone });
    }
  }

  private scheduleBotsForTurn(): void {
    const song = this.song;
    if (!song) return;
    const botIds = this.bots.map((b) => b.id).filter((id) => this.player(id)?.connected);
    if (this.config.mode === "classic") {
      const a = this.activePlayerId;
      if (a && botIds.includes(a)) this.botLater(rnd(2000, 4500), () => this.onPlace(a, this.botSlot(a)));
    } else if (this.config.mode === "together") {
      for (const id of botIds) this.botLater(rnd(3000, 9000), () => this.onPlace(id, this.botSlot(id)));
    } else {
      for (const id of botIds) {
        this.botLater(rnd(2500, 8000), () => {
          const truth = song.year < (this.referenceYear ?? 0) ? "before" : "after";
          const wrong = truth === "before" ? "after" : "before";
          this.onAnswer(id, Math.random() < 0.7 ? truth : wrong);
        });
      }
    }
  }

  private botSlot(id: string): number {
    const p = this.player(id);
    const song = this.song;
    if (!p || !song) return 0;
    const good = correctSlots(p.timeline, song.year);
    if (Math.random() < 0.55) return good[Math.floor(Math.random() * good.length)] as number;
    return Math.floor(Math.random() * (p.timeline.length + 1));
  }

  private onPlace(id: string, slot: number): void {
    const p = this.player(id);
    if (!p || !this.song) return;
    const isHuman = id === this.humanId;
    const err = (c: ErrorCode, m: string) => (isHuman ? this.fail(c, m) : undefined);
    if (this.phase !== "turn") return err("wrong_phase", "Fora da hora de posicionar.");
    if (this.config.mode === "beforeAfter") return err("bad_request", "Neste modo, responda antes ou depois.");
    if (this.config.mode === "classic" && id !== this.activePlayerId) return err("not_your_turn", "Não é a sua vez.");
    if (!Number.isInteger(slot) || slot < 0 || slot > p.timeline.length) return err("invalid_slot", "Espaço inválido.");
    if (this.placed.has(id)) return err("already_acted", "Você já posicionou.");
    this.placed.set(id, slot);
    if (this.config.mode === "classic") {
      this.startChallenge(slot);
    } else if (this.allAnswered()) {
      this.resolveRound();
    } else {
      this.publish();
    }
  }

  private onAnswer(id: string, answer: "before" | "after"): void {
    if (this.phase !== "turn" || this.config.mode !== "beforeAfter") {
      if (id === this.humanId) this.fail("wrong_phase", "Fora da hora.");
      return;
    }
    if (this.placed.has(id)) return;
    this.placed.set(id, answer);
    if (this.allAnswered()) this.resolveRound();
    else this.publish();
  }

  private allAnswered(): boolean {
    return this.players.filter((p) => p.connected).every((p) => this.placed.has(p.id));
  }

  private onGuess(id: string, g: ClientMessages["guess"]): void {
    if (this.phase !== "turn" && this.phase !== "challenge") return;
    if (this.config.mode === "classic" && id !== this.activePlayerId) return this.fail("not_your_turn", "Só quem joga a vez palpita.");
    if (this.audioSource === "youtube" && this.player(id)?.isDj) return this.fail("dj_blocked", "O DJ viu o título desta rodada.");
    this.guesses.set(id, g);
    this.emit("guessAck", { accepted: true });
  }

  private startChallenge(slot: number): void {
    this.phase = "challenge";
    this.pendingSlot = slot;
    this.phaseEndsAt = Date.now() + this.config.challengeSeconds * 1000;
    this.publish();
    // bots desafiam de vez em quando
    for (const b of this.bots) {
      const p = this.player(b.id);
      if (!p || b.id === this.activePlayerId || p.tokens < 1 || Math.random() > 0.35) continue;
      this.botLater(rnd(1500, 5500), () => {
        const free = this.freeSlots(b.id);
        const choice = free[Math.floor(Math.random() * free.length)];
        if (choice !== undefined) this.onChallenge(b.id, choice);
      });
    }
    this.maybeEndChallenge();
  }

  private freeSlots(exceptId: string): number[] {
    const active = this.player(this.activePlayerId ?? "");
    if (!active) return [];
    const taken = new Set<number>([this.pendingSlot ?? -1, ...this.challenges.map((c) => c.slot)]);
    void exceptId;
    return Array.from({ length: active.timeline.length + 1 }, (_, i) => i).filter((i) => !taken.has(i));
  }

  private canChallenge(p: PublicPlayer): boolean {
    if (!p.connected || p.id === this.activePlayerId || p.tokens < RULES.challengeCost) return false;
    if (p.isDj && this.audioSource === "youtube") return false;
    return !this.challenges.some((c) => c.playerId === p.id);
  }

  private maybeEndChallenge(): void {
    if (this.phase !== "challenge") return;
    if (!this.players.some((p) => this.canChallenge(p))) this.resolveRound();
  }

  private onChallenge(id: string, slot: number): void {
    const p = this.player(id);
    if (!p) return;
    const isHuman = id === this.humanId;
    const err = (c: ErrorCode, m: string) => (isHuman ? this.fail(c, m) : undefined);
    if (this.phase !== "challenge") return err("wrong_phase", "Não é hora de desafiar.");
    if (id === this.activePlayerId) return err("bad_request", "Você não pode desafiar a própria jogada.");
    if (p.isDj && this.audioSource === "youtube") return err("dj_blocked", "O DJ viu o título desta rodada.");
    if (p.tokens < RULES.challengeCost) return err("not_enough_tokens", "Você não tem fichas.");
    if (this.challenges.some((c) => c.playerId === id)) return err("already_acted", "Você já desafiou.");
    if (!this.freeSlots(id).includes(slot)) return err("invalid_slot", "Esse espaço não vale.");
    p.tokens -= RULES.challengeCost;
    this.spent.set(id, (this.spent.get(id) ?? 0) + RULES.challengeCost);
    this.challenges.push({ playerId: id, slot });
    this.publish();
    this.maybeEndChallenge();
  }

  private onSkip(id: string): void {
    const p = this.player(id);
    if (!p) return;
    if (this.config.mode !== "classic" || id !== this.activePlayerId) return this.fail("not_your_turn", "Não é a sua vez.");
    if (this.phase !== "turn") return this.fail("wrong_phase", "Só durante a jogada.");
    if (p.tokens < RULES.skipCost) return this.fail("not_enough_tokens", "Faltam fichas.");
    p.tokens -= RULES.skipCost;
    this.pickSong();
    this.spent.set(id, RULES.skipCost);
    this.phaseEndsAt = Date.now() + this.config.turnSeconds * 1000;
    this.publish();
    this.sendDjPlay();
  }

  private onBuy(id: string): void {
    const p = this.player(id);
    const song = this.song;
    if (!p || !song) return;
    if (this.config.mode !== "classic" || id !== this.activePlayerId) return this.fail("not_your_turn", "Não é a sua vez.");
    if (this.phase !== "turn") return this.fail("wrong_phase", "Só durante a jogada.");
    if (p.tokens < RULES.buyCost) return this.fail("not_enough_tokens", "Compra custa 3 fichas.");
    p.tokens -= RULES.buyCost;
    const card = this.cardOf(song);
    p.timeline = insertCard(p.timeline, card);
    this.enterReveal(card, [
      { playerId: id, correct: true, wonCard: true, earnedToken: false, spentTokens: RULES.buyCost },
    ]);
  }

  private onTurnTimeout(): void {
    if (this.config.mode === "classic") {
      const song = this.song;
      if (!song) return;
      // sem posicionar: erro, sem desafio
      this.enterReveal(this.cardOf(song), [
        { playerId: this.activePlayerId ?? "", correct: false, wonCard: false, earnedToken: false, spentTokens: 0 },
      ]);
    } else {
      this.resolveRound();
    }
  }

  private cardOf(song: MockSong): RevealedCard {
    return { songId: song.id, artist: song.artist, title: song.title, year: song.year };
  }

  private guessedRight(id: string): boolean {
    const g = this.guesses.get(id);
    const song = this.song;
    if (!g || !song) return false;
    const norm = (t?: string) => (t ?? "").toLowerCase().normalize("NFD").replace(/[^a-z0-9]/g, "");
    return norm(g.artist) !== "" && norm(g.artist) === norm(song.artist) && norm(g.title) === norm(song.title);
  }

  private resolveRound(): void {
    const song = this.song;
    if (!song) return;
    const card = this.cardOf(song);
    const results: RoundResult[] = [];
    const award = (id: string, correct: boolean, wonCard: boolean, extraToken = false) => {
      const p = this.player(id);
      if (!p) return;
      const earned = this.guessedRight(id) || extraToken;
      if (earned && p.tokens < RULES.maxTokens) p.tokens += 1;
      if (wonCard) p.timeline = insertCard(p.timeline, card);
      results.push({ playerId: id, correct, wonCard, earnedToken: earned, spentTokens: this.spent.get(id) ?? 0 });
    };

    if (this.config.mode === "classic") {
      const active = this.player(this.activePlayerId ?? "");
      if (!active) return;
      const placed = this.placed.get(active.id);
      const good = correctSlots(active.timeline, song.year);
      const activeOk = typeof placed === "number" && good.includes(placed);
      this.revealSlots = true;
      award(active.id, activeOk, activeOk);
      const winnerChallenger = activeOk ? undefined : this.challenges.find((c) => good.includes(c.slot));
      for (const c of this.challenges) {
        const ok = good.includes(c.slot);
        const steals = winnerChallenger?.playerId === c.playerId;
        const p = this.player(c.playerId);
        if (!p) continue;
        if (steals) p.timeline = insertCard(p.timeline, card);
        results.push({ playerId: c.playerId, correct: ok, wonCard: steals, earnedToken: false, spentTokens: this.spent.get(c.playerId) ?? 0 });
      }
    } else if (this.config.mode === "together") {
      let first = true;
      for (const p of this.players) {
        const slot = this.placed.get(p.id);
        const ok = typeof slot === "number" && correctSlots(p.timeline, song.year).includes(slot);
        award(p.id, ok, ok, ok && first);
        if (ok) first = false;
      }
    } else {
      for (const p of this.players) {
        const ans = this.placed.get(p.id);
        const truth = song.year < (this.referenceYear ?? 0) ? "before" : "after";
        const ok = ans === truth;
        award(p.id, ok, ok);
      }
    }
    this.enterReveal(card, results, true);
  }

  private enterReveal(card: RevealedCard, results: RoundResult[], already = false): void {
    void already;
    this.clearTimers();
    this.phase = "reveal";
    this.revealSlots = true;
    this.reveal = { card, results };
    this.phaseEndsAt = Date.now() + RULES.revealSeconds * 1000;
    this.publish();
    this.emit("djStop", { round: this.round });
    // DJ bot avança logo depois (quando o humano não é o DJ).
    if (!this.asDj) this.botLater((RULES.revealSeconds - 1) * 1000, () => this.advance());
  }

  private advance(): void {
    if (this.phase !== "reveal") return;
    const target = this.config.targetCards;
    const reached = this.players.filter((p) => p.timeline.length >= target);
    if (reached.length > 0 || this.deck.length === 0) {
      const ranked = [...this.players].sort(
        (a, b) => b.timeline.length - a.timeline.length || b.tokens - a.tokens,
      );
      this.winnerId = ranked[0]?.id;
      this.phase = "ended";
      this.phaseEndsAt = undefined;
      this.publish();
      return;
    }
    this.nextRound();
  }

  leave(): void {
    this.clearTimers();
    if (this.ticker) clearInterval(this.ticker);
    this.patch({ status: "closed" });
  }
}
