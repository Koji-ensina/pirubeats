import { randomBytes } from "node:crypto";
import { Room, type Client } from "@colyseus/core";
import {
  IMPROVISA_ROOM,
  LIMITS,
  addPlayer,
  createRoomState,
  removePlayer,
  setPlayerConnected,
  setTvConnected,
  type ErrorCode,
  type JoinOptions,
  type PublicRoomState,
  type ServerMessages,
} from "@cronobeat/improvisa";
import type { RoomCodeRegistry } from "./roomCodes.js";

export { IMPROVISA_ROOM };

export interface ImprovisaRoomInfo {
  code: string;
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
  log?: (...args: unknown[]) => void;
}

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
  private game!: PublicRoomState;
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
    this.game = createRoomState(this.code, options.mode ?? "role");
    this.updateInfo();
    this.onMessage("ping", () => {});
    this.onMessage("*", (client: Client, type: string | number) => {
      client.send("error", { code: "bad_request", message: `Mensagem desconhecida: ${String(type)}` } satisfies ServerMessages["error"]);
    });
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
      if (this.tvClient || this.hasSeat("tv")) throw new JoinRefused("tv_taken", "Esta sala já tem uma TV.");
      const newToken = this.newToken({ role: "tv" });
      this.seats.set(client.sessionId, { role: "tv" });
      this.tvClient = client;
      this.game = setTvConnected(this.game, true);
      client.send("welcome", { role: "tv", reconnectToken: newToken } satisfies ServerMessages["welcome"]);
      this.publish(client);
      return;
    }

    const playerId = `p_${randomBytes(6).toString("hex")}`;
    const result = addPlayer(this.game, { id: playerId, nickname: options.nickname, avatar: options.avatar });
    if (!result.ok) throw new JoinRefused(result.code, result.message);
    this.game = result.state;
    const seat: Seat = { role: "player", playerId };
    const newToken = this.newToken(seat);
    this.seats.set(client.sessionId, seat);
    client.send("welcome", { role: "player", playerId, reconnectToken: newToken } satisfies ServerMessages["welcome"]);
    this.publish(client);
  }

  /** Voltou pelo token (recarregou a página): assume o lugar que já era dele. */
  private resume(client: Client, seat: Seat, token: string) {
    for (const [sessionId, s] of this.seats) {
      const same = s.role === seat.role && (s.role === "tv" || (seat.role === "player" && s.playerId === seat.playerId));
      if (!same || sessionId === client.sessionId) continue;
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
      this.game = setTvConnected(this.game, true);
      client.send("welcome", { role: "tv", reconnectToken: token } satisfies ServerMessages["welcome"]);
    } else {
      this.game = setPlayerConnected(this.game, seat.playerId, true);
      client.send("welcome", { role: "player", playerId: seat.playerId, reconnectToken: token } satisfies ServerMessages["welcome"]);
    }
    this.publish(client);
  }

  override onDrop(client: Client) {
    const seat = this.seats.get(client.sessionId);
    if (!seat) return;
    if (seat.role === "tv") {
      if (this.tvClient?.sessionId === client.sessionId) this.tvClient = null;
      this.game = setTvConnected(this.game, false);
    } else {
      this.game = setPlayerConnected(this.game, seat.playerId, false);
    }
    this.publish();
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
      this.game = setTvConnected(this.game, true);
    } else {
      this.game = setPlayerConnected(this.game, seat.playerId, true);
    }
    this.publish(client);
  }

  override onLeave(client: Client) {
    const seat = this.seats.get(client.sessionId);
    if (!seat) return; // trocou de conexão pelo token
    this.seats.delete(client.sessionId);
    this.forgetToken(seat);
    if (seat.role === "tv") {
      if (this.tvClient?.sessionId === client.sessionId) this.tvClient = null;
      this.game = setTvConnected(this.game, false);
    } else {
      // No lobby quem sai some da lista (e libera o apelido).
      this.game = removePlayer(this.game, seat.playerId);
    }
    this.publish();
  }

  // ------------------------------------------------------------------ internos

  private hasSeat(role: "tv"): boolean {
    for (const s of this.seats.values()) if (s.role === role) return true;
    return false;
  }

  private newToken(seat: Seat): string {
    const token = randomBytes(18).toString("base64url");
    this.tokens.set(token, seat);
    return token;
  }

  private forgetToken(seat: Seat) {
    for (const [token, s] of this.tokens) {
      const same = s.role === seat.role && (s.role === "tv" || (seat.role === "player" && s.playerId === seat.playerId));
      if (same) this.tokens.delete(token);
    }
  }

  private publish(extra?: Client) {
    const body: ServerMessages["state"] = { state: this.game, serverNow: this.now() };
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
    this.services.rooms.set(this.code, {
      code: this.code,
      players: this.game.players.length,
      maxPlayers: this.game.maxPlayers,
      tvConnected: this.game.tvConnected,
    });
  }
}
