import { randomBytes, randomInt } from "node:crypto";
import { Room, type Client } from "@colyseus/core";
import {
  RULES,
  type ClientMessages,
  type ClientMessageType,
  type JoinOptions,
  type Phase,
  type ServerMessages,
} from "@cronobeat/shared";
import {
  createEngine,
  type Engine,
  type EngineAction,
  type EngineEffect,
  type GameState,
  type MatchesAnswer,
} from "@cronobeat/engine";
import type { DeckStore } from "./decks.js";
import type { PreviewResolver } from "./preview.js";
import type { RoomCodeRegistry } from "./roomCodes.js";
import type { YearReportLog } from "./yearReports.js";

export interface RoomInfo {
  code: string;
  phase: Phase;
  players: number;
  maxPlayers: number;
}

export interface Services {
  decks: DeckStore;
  previews: PreviewResolver;
  yearReports: YearReportLog;
  codes: RoomCodeRegistry;
  /** Salas abertas por código (para GET /rooms/:code). */
  rooms: Map<string, RoomInfo>;
  matchesAnswer?: MatchesAnswer;
  now?: () => number;
  /** Intervalo do laço de tick (ms). Padrão 250. */
  tickMs?: number;
  /** Falhas seguidas de prévia antes de mandar o djPlay sem URL (Deezer fora do ar). Padrão 3. */
  maxPreviewFailures?: number;
  /** Prazo de reconexão (s). Padrão 60. */
  reconnectSeconds?: number;
  log?: (...args: unknown[]) => void;
}

const CLIENT_MESSAGES: ClientMessageType[] = [
  "configure",
  "passDj",
  "start",
  "place",
  "answerBeforeAfter",
  "guess",
  "challenge",
  "skip",
  "buy",
  "next",
  "skipBroken",
  "playback",
  "reportYear",
  "rematch",
];


export function createRoomClass(services: Services) {
  return class BoundCronobeatRoom extends CronobeatRoom {
    override services = services;
  };
}

export class CronobeatRoom extends Room {
  services!: Services;
  private engine!: Engine;
  private game!: GameState;
  private code = "";
  /** sessionId -> playerId */
  private sessions = new Map<string, string>();
  /** playerId -> cliente atual */
  private clientsByPlayer = new Map<string, Client>();
  /** reconnectToken -> playerId */
  private tokens = new Map<string, string>();
  private tokenByPlayer = new Map<string, string>();
  private previewFailures = 0;

  private now(): number {
    return (this.services.now ?? Date.now)();
  }

  override onCreate(options: Partial<JoinOptions> = {}) {
    this.code = this.services.codes.allocate();
    this.roomId = this.code;
    this.maxClients = RULES.maxPlayers + 4; // folga para reconexões pendentes; o limite real é do engine
    this.engine = createEngine({ matchesAnswer: this.services.matchesAnswer });
    let game: GameState;
    try {
      game = this.engine.createGame({ code: this.code, seed: randomInt(2 ** 31), config: options.config });
    } catch {
      game = this.engine.createGame({ code: this.code, seed: randomInt(2 ** 31) });
    }
    this.game = game;
    this.updateInfo();

    for (const type of CLIENT_MESSAGES) {
      this.onMessage(type, (client: Client, body: unknown) => this.onClientMessage(client, type, body));
    }
    this.onMessage("*", (client: Client, type: string | number) => {
      this.sendTo(client, "error", { code: "bad_request", message: `Mensagem desconhecida: ${String(type)}` });
    });

    this.clock.setInterval(() => {
      const r = this.engine.tick(this.game, this.now());
      this.commit(r.state, r.effects);
    }, this.services.tickMs ?? 250);
  }

  override onDispose() {
    this.services.codes.release(this.code);
    this.services.rooms.delete(this.code);
  }

  override async onJoin(client: Client, options: Partial<JoinOptions> = {}) {
    const token = typeof options.reconnectToken === "string" ? options.reconnectToken : undefined;
    const known = token ? this.tokens.get(token) : undefined;
    if (known && this.game.players.some((p) => p.id === known)) {
      // Volta pelo reconnectToken (ex.: recarregou a página): assume o mesmo jogador.
      const previous = this.clientsByPlayer.get(known);
      if (previous && previous.sessionId !== client.sessionId) {
        this.sessions.delete(previous.sessionId);
        try {
          previous.leave(4001, "Conectado em outro lugar.");
        } catch {
          /* já caiu */
        }
      }
      this.bind(client, known);
      this.sendTo(client, "welcome", { playerId: known, reconnectToken: token as string });
      const r = this.engine.apply(this.game, { type: "reconnect", playerId: known }, this.now());
      const resentPlay = r.effects.some((e) => e.type === "djPlay");
      this.commit(r.state, r.effects, { forceState: true, extra: client });
      // Já constava como conectado (outra aba): reenviar o som ao DJ se for o caso.
      if (!resentPlay && this.game.djId === known) {
        const play = this.engine.currentPlay(this.game);
        if (play) this.runEffects([play]);
      }
      return;
    }

    const playerId = `p_${randomBytes(6).toString("hex")}`;
    const r = this.engine.apply(
      this.game,
      {
        type: "join",
        playerId,
        nickname: typeof options.nickname === "string" ? options.nickname : "",
        avatar: typeof options.avatar === "string" ? options.avatar : "",
      },
      this.now(),
    );
    const error = r.effects.find((e) => e.type === "error");
    if (error && error.type === "error") throw new Error(error.code);
    const newToken = randomBytes(18).toString("base64url");
    this.tokens.set(newToken, playerId);
    this.tokenByPlayer.set(playerId, newToken);
    this.bind(client, playerId);
    this.sendTo(client, "welcome", { playerId, reconnectToken: newToken });
    this.commit(r.state, r.effects, { forceState: true, extra: client });
  }

  override onDrop(client: Client) {
    const playerId = this.sessions.get(client.sessionId);
    if (!playerId) return;
    this.apply({ type: "disconnect", playerId });
    try {
      // A rejeição (prazo vencido ou sala sendo descartada) é tratada pelo Colyseus, que chama onLeave.
      this.allowReconnection(client, this.services.reconnectSeconds ?? 60).catch(() => {});
    } catch {
      // Sala sendo descartada (desligamento): nada a fazer.
    }
  }

  override onReconnect(client: Client) {
    const playerId = this.sessions.get(client.sessionId);
    if (!playerId) return;
    this.clientsByPlayer.set(playerId, client);
    const r = this.engine.apply(this.game, { type: "reconnect", playerId }, this.now());
    this.commit(r.state, r.effects, { forceState: true, extra: client });
  }

  override onLeave(client: Client) {
    const playerId = this.sessions.get(client.sessionId);
    if (!playerId) return; // trocou de conexão via reconnectToken
    this.sessions.delete(client.sessionId);
    if (this.clientsByPlayer.get(playerId)?.sessionId === client.sessionId) this.clientsByPlayer.delete(playerId);
    this.apply({ type: "leave", playerId });
    // No lobby o jogador sai de vez: o token deixa de valer.
    if (!this.game.players.some((p) => p.id === playerId)) {
      const token = this.tokenByPlayer.get(playerId);
      if (token) this.tokens.delete(token);
      this.tokenByPlayer.delete(playerId);
    }
  }

  // ------------------------------------------------------------------ internos

  private bind(client: Client, playerId: string) {
    this.sessions.set(client.sessionId, playerId);
    this.clientsByPlayer.set(playerId, client);
  }

  private sendTo<K extends keyof ServerMessages>(client: Client, type: K, body: ServerMessages[K]) {
    client.send(type, body);
  }

  private sendToPlayer<K extends keyof ServerMessages>(playerId: string, type: K, body: ServerMessages[K]) {
    const client = this.clientsByPlayer.get(playerId);
    if (client) this.sendTo(client, type, body);
  }

  private async onClientMessage(client: Client, type: ClientMessageType, raw: unknown) {
    const playerId = this.sessions.get(client.sessionId);
    if (!playerId) return;
    const body = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
    let action: EngineAction;
    switch (type) {
      case "start": {
        const deck = await this.services.decks.get(this.game.config.deckId);
        if (!deck) {
          this.sendTo(client, "error", { code: "bad_request", message: `Baralho não encontrado: ${this.game.config.deckId}` });
          return;
        }
        if (deck.available === false) {
          this.sendTo(client, "error", { code: "bad_request", message: `O baralho "${deck.name}" tem poucas músicas (${deck.count}; o mínimo é ${deck.minSongs}). Escolha outro.` });
          return;
        }
        action = { type: "start", playerId, songs: deck.songs };
        break;
      }
      case "configure":
        action = { type: "configure", playerId, config: body as ClientMessages["configure"] };
        break;
      case "passDj":
        action = { type: "passDj", playerId, to: String(body.to ?? "") };
        break;
      case "place":
        action = { type: "place", playerId, slot: body.slot as number };
        break;
      case "challenge":
        action = { type: "challenge", playerId, slot: body.slot as number };
        break;
      case "answerBeforeAfter":
        action = { type: "answerBeforeAfter", playerId, answer: body.answer as "before" | "after" };
        break;
      case "guess":
        action = {
          type: "guess",
          playerId,
          artist: typeof body.artist === "string" ? body.artist.slice(0, 200) : undefined,
          title: typeof body.title === "string" ? body.title.slice(0, 200) : undefined,
        };
        break;
      case "skipBroken":
        action = { type: "skipBroken", playerId, reason: typeof body.reason === "string" ? body.reason.slice(0, 200) : "" };
        break;
      case "playback":
        action = { type: "playback", playerId, status: body.status as ClientMessages["playback"]["status"] };
        break;
      case "reportYear":
        action = {
          type: "reportYear",
          playerId,
          songId: body.songId as string,
          note: typeof body.note === "string" ? body.note : undefined,
        };
        break;
      default:
        action = { type, playerId } as EngineAction;
    }
    this.apply(action);
  }

  private apply(action: EngineAction) {
    const r = this.engine.apply(this.game, action, this.now());
    this.commit(r.state, r.effects);
  }

  private commit(state: GameState, effects: EngineEffect[], opts: { forceState?: boolean; extra?: Client } = {}) {
    const changed = state !== this.game;
    this.game = state;
    if (changed || opts.forceState) {
      this.broadcastState(opts.extra);
      this.updateInfo();
    }
    this.runEffects(effects);
  }

  private broadcastState(extra?: Client) {
    const body: ServerMessages["state"] = { state: this.engine.toPublicState(this.game), serverNow: this.now() };
    const sent = new Set<string>();
    // Só para clientes com jogador associado.
    for (const client of this.clients) {
      if (this.sessions.has(client.sessionId)) {
        client.send("state", body);
        sent.add(client.sessionId);
      }
    }
    // Quem ainda está entrando (onJoin) pode não constar em this.clients.
    if (extra && !sent.has(extra.sessionId)) extra.send("state", body);
  }

  private updateInfo() {
    this.services.rooms.set(this.code, {
      code: this.code,
      phase: this.game.phase,
      players: this.game.players.length,
      maxPlayers: RULES.maxPlayers,
    });
  }

  private runEffects(effects: EngineEffect[]) {
    for (const effect of effects) {
      switch (effect.type) {
        case "djPlay":
          void this.sendPlay(effect);
          break;
        case "djStop":
          this.sendToPlayer(effect.to, "djStop", { round: effect.round });
          break;
        case "error":
          this.sendToPlayer(effect.to, "error", { code: effect.code, message: effect.message });
          break;
        case "guessAck":
          this.sendToPlayer(effect.to, "guessAck", { accepted: effect.accepted });
          break;
        case "yearReport": {
          const p = this.game.players.find((x) => x.id === effect.playerId);
          void this.services.yearReports.append({
            at: new Date(this.now()).toISOString(),
            room: this.code,
            playerId: effect.playerId,
            nickname: p?.nickname,
            songId: effect.songId,
            artist: effect.card?.artist,
            title: effect.card?.title,
            year: effect.card?.year,
            note: effect.note,
          });
          break;
        }
        case "playback":
          this.services.log?.(`[${this.code}] playback do DJ: ${effect.status}`);
          break;
      }
    }
  }

  /** Envia djPlay ao DJ; na fonte Deezer busca antes a URL fresca da prévia. */
  private async sendPlay(effect: Extract<EngineEffect, { type: "djPlay" }>) {
    if (effect.command.source !== "deezer") {
      this.sendToPlayer(effect.to, "djPlay", effect.command);
      return;
    }
    const previewUrl = effect.deezerId !== undefined ? await this.services.previews.resolve(effect.deezerId) : undefined;
    // A rodada pode ter mudado enquanto buscávamos.
    const round = this.game.round;
    const stillCurrent =
      round?.playSeq === effect.playSeq &&
      this.game.djId === effect.to &&
      (this.game.phase === "turn" || this.game.phase === "challenge");
    if (!stillCurrent) return;
    if (previewUrl) {
      this.previewFailures = 0;
      this.sendToPlayer(effect.to, "djPlay", { ...effect.command, previewUrl });
      return;
    }
    this.previewFailures += 1;
    if (this.previewFailures <= (this.services.maxPreviewFailures ?? 3)) {
      this.services.log?.(`[${this.code}] sem prévia para deezer ${effect.deezerId}; sorteando outra`);
      this.apply({ type: "mediaUnavailable", playSeq: effect.playSeq });
    } else {
      // Deezer parece fora do ar: manda sem URL; o DJ pode pedir skipBroken.
      this.sendToPlayer(effect.to, "djPlay", effect.command);
    }
  }
}
