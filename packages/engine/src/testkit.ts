/**
 * Utilitários para testes (do engine e do servidor). Não usar em produção.
 */
import type { Song } from "@cronobeat/shared";
import { createEngine, isSlotCorrect, type Engine, type EngineOptions } from "./engine.js";
import type { EngineAction, EngineEffect, GameState } from "./types.js";

/** Baralho sintético: anos distintos e títulos distintos ("Titulo Secreto N"). */
export function makeDeck(
  count: number,
  opts: { startYear?: number; youtubeEvery?: number; previewAll?: boolean; yearOf?: (i: number) => number } = {},
): Song[] {
  const startYear = opts.startYear ?? 1951;
  const youtubeEvery = opts.youtubeEvery ?? 2;
  return Array.from({ length: count }, (_, i) => {
    const song: Song = {
      id: `song-${i}`,
      artist: `Artista Oculto ${i}`,
      title: `Titulo Secreto ${i}`,
      year: opts.yearOf ? opts.yearOf(i) : startYear + i,
      pack: "test",
      deezerId: 1000 + i,
      hasPreview: true,
    };
    if (youtubeEvery > 0 && i % youtubeEvery === 0) song.youtubeId = `yt${i}`;
    return song;
  });
}

/** Partida simulada que guarda estado, relógio e todos os efeitos. */
export class Sim {
  engine: Engine;
  state: GameState;
  now: number;
  effects: EngineEffect[] = [];
  last: EngineEffect[] = [];

  constructor(opts: { seed?: number; code?: string; now?: number; engine?: EngineOptions; config?: Partial<GameState["config"]> } = {}) {
    this.engine = createEngine(opts.engine);
    this.now = opts.now ?? Date.UTC(2026, 0, 1);
    this.state = this.engine.createGame({ code: opts.code ?? "ABCD", seed: opts.seed ?? 42, config: opts.config });
  }

  act(action: EngineAction): EngineEffect[] {
    const r = this.engine.apply(this.state, action, this.now);
    this.state = r.state;
    this.last = r.effects;
    this.effects.push(...r.effects);
    return r.effects;
  }

  advance(ms: number): EngineEffect[] {
    this.now += ms;
    const r = this.engine.tick(this.state, this.now);
    this.state = r.state;
    this.last = r.effects;
    this.effects.push(...r.effects);
    return r.effects;
  }

  /** Avança o relógio até o fim da fase atual. */
  expire(): EngineEffect[] {
    const end = this.state.phaseEndsAt;
    if (end === undefined) throw new Error("fase sem cronômetro");
    return this.advance(Math.max(0, end - this.now));
  }

  join(...ids: string[]) {
    for (const id of ids) this.act({ type: "join", playerId: id, nickname: id, avatar: "a" });
  }

  get pub() {
    return this.engine.toPublicState(this.state);
  }

  player(id: string) {
    const p = this.state.players.find((x) => x.id === id);
    if (!p) throw new Error(`sem jogador ${id}`);
    return p;
  }

  get song() {
    if (!this.state.round) throw new Error("sem rodada");
    return this.state.round.song;
  }

  /** Um slot certo para a música atual na linha do tempo do jogador. */
  correctSlot(playerId: string): number {
    const tl = this.player(playerId).timeline;
    for (let s = 0; s <= tl.length; s++) if (isSlotCorrect(tl, s, this.song.year)) return s;
    throw new Error("sem slot certo");
  }

  wrongSlot(playerId: string, exclude: number[] = []): number | undefined {
    const tl = this.player(playerId).timeline;
    for (let s = 0; s <= tl.length; s++) {
      if (!exclude.includes(s) && !isSlotCorrect(tl, s, this.song.year)) return s;
    }
    return undefined;
  }

  errors(to?: string) {
    return this.last.filter((e) => e.type === "error" && (to === undefined || e.to === to));
  }
}
