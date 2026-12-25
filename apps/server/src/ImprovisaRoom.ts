import { randomBytes, randomInt } from "node:crypto";
import { Room, type Client } from "@colyseus/core";
import {
  IMPROVISA_ROOM,
  LIMITS,
  apply,
  createGame,
  currentTask,
  tick,
  toPublic,
  type Action,
  type ChaosKind,
  type ClientMessageType,
  type ClientMessages,
  type Effect,
  type ErrorCode,
  type GameState,
  type JoinOptions,
  type Result,
  type ServerMessages,
  type Timings,
} from "@cronobeat/improvisa";
import type { RoomCodeRegistry } from "./roomCodes.js";

export { IMPROVISA_ROOM };

export interface ImprovisaRoomInfo {
  code: string;
  phase: string;
  players: number;
  maxPlayers: number;
  tvConnected: boolean;
}

export interface ImprovisaServices {
  /** Os mesmos códigos do Cronobeat: o roomId do Colyseus é o código, então não podem repetir entre os jogos. */
  codes: RoomCodeRegistry;
  rooms: Map<string, ImprovisaRoomInfo>;
  /** Prazo para voltar depois de cair (s). Padrão 120 para a TV e 60 para os celulares. */
  reconnectSeconds?: number;
  now?: () => number;
  /** Intervalo do laço de tick (ms). Padrão 250. */
  tickMs?: number;
  /** Tempos das fases (testes usam valores curtos). */
  timings?: Partial<Timings>;
  log?: (...args: unknown[]) => void;
}

const CLIENT_MESSAGES: ClientMessageType[] = ["ping", "ready", "vote", "submit", "next", "skip", "restart", "chat", "react", "chaos", "rate"];

/** Erro recusando a entrada: o Colyseus leva a mensagem ao navegador. */
class JoinRefused extends Error {
  constructor(readonly code: ErrorCode, message: string) {
    super(message);
  }
}

export function createImprovisaRoomClass(services: ImprovisaServices) {
  return class BoundImprovisaRoom extends ImprovisaRoom {
    override services = services;
  };
}

type Seat = { role: "tv" } | { role: "player"; playerId: string };

export class ImprovisaRoom extends Room {
  services!: ImprovisaServices;
  private code = "";
  private game!: GameState;
  /** sessionId -> lugar */
  private seats = new Map<string, Seat>();
  /** token de reconexão -> lugar */
  private tokens = new Map<string, Seat>();
  private tvClient: Client | null = null;

  private now(): number {
    return (this.services.now ?? Date.now)();
  }

  override onCreate(options: Partial<JoinOptions> = {}) {
    this.code = this.services.codes.allocate();
    this.roomId = this.code;
    this.maxClients = LIMITS.maxPlayers + 4; // folga: TV + conexões pendentes de reconexão
    this.game = createGame({ code: this.code, seed: randomInt(2 ** 31), mode: options.mode ?? "role", timings: this.services.timings });
    this.updateInfo();

    for (const type of CLIENT_MESSAGES) {
      this.onMessage(type, (client: Client, body: unknown) => this.onClientMessage(client, type, body));
    }
    this.onMessage("*", (client: Client, type: string | number) => {
      this.sendError(client, "bad_request", `Mensagem desconhecida: ${String(type)}`);
    });

    this.clock.setInterval(() => this.commit(tick(this.game, this.now())), this.services.tickMs ?? 250);
  }

  override onDispose() {
    this.services.codes.release(this.code);
    this.services.rooms.delete(this.code);
  }

  override onJoin(client: Client, options: Partial<JoinOptions> = {}) {
    const token = typeof options.reconnectToken === "string" ? options.reconnectToken : undefined;
    const known = token ? this.tokens.get(token) : undefined;
    if (token && known) {
      this.resume(client, known, token);
      return;
    }

    if (options.role === "tv") {
      // A primeira conexão é a que criou a sala; uma segunda TV só entra com o token da primeira.
      if (this.tvClient || this.hasTvSeat()) throw new JoinRefused("tv_taken", "Esta sala já tem uma TV.");
      const newToken = this.newToken({ role: "tv" });
      this.seats.set(client.sessionId, { role: "tv" });
      this.tvClient = client;
      client.send("welcome", { role: "tv", reconnectToken: newToken } satisfies ServerMessages["welcome"]);
      this.commit(apply(this.game, { type: "tv", connected: true }, this.now()), client);
      return;
    }

    const playerId = `p_${randomBytes(6).toString("hex")}`;
    const result = apply(this.game, { type: "join", playerId, nickname: options.nickname, avatar: options.avatar }, this.now());
    if (result.error) throw new JoinRefused(result.error.code, result.error.message);
    const seat: Seat = { role: "player", playerId };
    const newToken = this.newToken(seat);
    this.seats.set(client.sessionId, seat);
    client.send("welcome", { role: "player", playerId, reconnectToken: newToken } satisfies ServerMessages["welcome"]);
    this.commit(result, client);
  }

  /** Voltou pelo token (recarregou a página): assume o lugar que já era dele. */
  private resume(client: Client, seat: Seat, token: string) {
    for (const [sessionId, s] of this.seats) {
      if (sessionId === client.sessionId || !sameSeat(s, seat)) continue;
      this.seats.delete(sessionId);
      const old = this.clients.find((c) => c.sessionId === sessionId);
      try {
        old?.leave(4001, "Conectado em outro lugar.");
      } catch {
        /* já caiu */
      }
    }
    this.seats.set(client.sessionId, seat);
    if (seat.role === "tv") {
      this.tvClient = client;
      client.send("welcome", { role: "tv", reconnectToken: token } satisfies ServerMessages["welcome"]);
      this.commit(apply(this.game, { type: "tv", connected: true }, this.now()), client);
    } else {
      client.send("welcome", { role: "player", playerId: seat.playerId, reconnectToken: token } satisfies ServerMessages["welcome"]);
      this.commit(apply(this.game, { type: "reconnect", playerId: seat.playerId }, this.now()), client, true);
    }
  }

  override onDrop(client: Client) {
    const seat = this.seats.get(client.sessionId);
    if (!seat) return;
    if (seat.role === "tv") {
      if (this.tvClient?.sessionId === client.sessionId) this.tvClient = null;
      this.commit(apply(this.game, { type: "tv", connected: false }, this.now()));
    } else {
      this.commit(apply(this.game, { type: "disconnect", playerId: seat.playerId }, this.now()));
    }
    const seconds = this.services.reconnectSeconds ?? (seat.role === "tv" ? 120 : 60);
    try {
      this.allowReconnection(client, seconds).catch(() => {});
    } catch {
      /* sala sendo descartada */
    }
  }

  override onReconnect(client: Client) {
    const seat = this.seats.get(client.sessionId);
    if (!seat) return;
    if (seat.role === "tv") {
      this.tvClient = client;
      this.commit(apply(this.game, { type: "tv", connected: true }, this.now()), client);
    } else {
      this.commit(apply(this.game, { type: "reconnect", playerId: seat.playerId }, this.now()), client, true);
    }
  }

  override onLeave(client: Client) {
    const seat = this.seats.get(client.sessionId);
    if (!seat) return; // trocou de conexão pelo token
    this.seats.delete(client.sessionId);
    this.forgetToken(seat);
    if (seat.role === "tv") {
      if (this.tvClient?.sessionId === client.sessionId) this.tvClient = null;
      this.commit(apply(this.game, { type: "tv", connected: false }, this.now()));
    } else {
      // No lobby quem sai some da lista (e libera o apelido); na partida fica como ausente.
      this.commit(apply(this.game, { type: "leave", playerId: seat.playerId }, this.now()));
    }
  }

  // ------------------------------------------------------------------ internos

  private onClientMessage(client: Client, type: ClientMessageType, raw: unknown) {
    const seat = this.seats.get(client.sessionId);
    if (!seat || seat.role !== "player" || type === "ping") return;
    const playerId = seat.playerId;
    const body = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
    let action: Action;
    switch (type) {
      case "ready":
        action = { type: "ready", playerId, ready: (body as Partial<ClientMessages["ready"]>).ready === true };
        break;
      case "vote":
        action = { type: "vote", playerId, genreId: String(body.genreId ?? "") };
        break;
      case "submit":
        action = { type: "submit", playerId, title: body.title, caption: body.caption, emoji: body.emoji };
        break;
      case "next":
      case "skip":
      case "restart":
        action = { type, playerId };
        break;
      case "rate":
        action = { type: "rate", playerId, stars: body.stars, bestSlide: body.bestSlide, pivotOk: body.pivotOk };
        break;
      case "chat":
        action = { type: "chat", playerId, text: body.text };
        break;
      case "react":
        action = { type: "react", playerId, emoji: body.emoji };
        break;
      case "chaos":
        action = { type: "chaos", playerId, kind: body.kind as ChaosKind, emoji: body.emoji };
        break;
      default:
        return;
    }
    const result = apply(this.game, action, this.now());
    if (result.error) this.sendError(client, result.error.code, result.error.message);
    this.commit(result);
  }

  /** Guarda o novo estado, avisa todo mundo e entrega as tarefas privadas. */
  private commit(result: Result, extra?: Client, resendTask = false) {
    const changed = result.state !== this.game;
    this.game = result.state;
    if (changed || extra) this.publish(extra);
    this.runEffects(result.effects);
    if (resendTask && extra) {
      const seat = this.seats.get(extra.sessionId);
      if (seat?.role === "player") extra.send("task", currentTask(this.game, seat.playerId) satisfies ServerMessages["task"]);
    }
  }

  private runEffects(effects: Effect[]) {
    for (const fx of effects) {
      const client = this.clientOf(fx.to);
      if (client) client.send("task", fx.task satisfies ServerMessages["task"]);
    }
  }

  private clientOf(playerId: string): Client | undefined {
    for (const [sessionId, seat] of this.seats) {
      if (seat.role === "player" && seat.playerId === playerId) return this.clients.find((c) => c.sessionId === sessionId);
    }
    return undefined;
  }

  private sendError(client: Client, code: ErrorCode, message: string) {
    client.send("error", { code, message } satisfies ServerMessages["error"]);
  }

  private hasTvSeat(): boolean {
    for (const s of this.seats.values()) if (s.role === "tv") return true;
    return false;
  }

  private newToken(seat: Seat): string {
    const token = randomBytes(18).toString("base64url");
    this.tokens.set(token, seat);
    return token;
  }

  private forgetToken(seat: Seat) {
    for (const [token, s] of this.tokens) if (sameSeat(s, seat)) this.tokens.delete(token);
  }

  private publish(extra?: Client) {
    const body: ServerMessages["state"] = { state: toPublic(this.game), serverNow: this.now() };
    const sent = new Set<string>();
    for (const client of this.clients) {
      if (this.seats.has(client.sessionId)) {
        client.send("state", body);
        sent.add(client.sessionId);
      }
    }
    // Quem ainda está entrando (onJoin) pode não constar em this.clients.
    if (extra && !sent.has(extra.sessionId)) extra.send("state", body);
    this.updateInfo();
  }

  private updateInfo() {
    const room = toPublic(this.game);
    this.services.rooms.set(this.code, {
      code: this.code,
      phase: room.phase,
      players: room.players.length,
      maxPlayers: room.maxPlayers,
      tvConnected: room.tvConnected,
    });
  }
}

function sameSeat(a: Seat, b: Seat): boolean {
  return a.role === b.role && (a.role === "tv" || (b.role === "player" && a.playerId === b.playerId));
}
