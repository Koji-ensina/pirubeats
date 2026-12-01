import { Client, type Room } from "@colyseus/sdk";
import {
  ROOM_NAME,
  type ClientMessages,
  type ClientMessageType,
  type DjPlayCommand,
  type ErrorCode,
  type JoinOptions,
  type PublicRoomState,
} from "@cronobeat/shared";
import { BaseConnection, serverUrl, removeSession, saveSession, type SavedSession } from "./connection";

/**
 * Conexão real com o servidor Colyseus. O estado vem pela mensagem `state` (JSON simples),
 * nunca por `room.state`.
 *
 * SUPOSIÇÃO (a confirmar com o servidor): o código curto da sala é o próprio roomId do Colyseus,
 * então entrar por código = `client.joinById(code)`. Se o servidor usar outra resolução
 * (ex.: GET /rooms/:code), só `join` abaixo muda.
 */
export class ColyseusConnection extends BaseConnection {
  readonly kind = "colyseus" as const;
  private room: Room | null = null;
  private readonly joinOptions: JoinOptions;
  private leaving = false;

  private constructor(options: JoinOptions) {
    super();
    this.joinOptions = options;
  }

  static async create(options: JoinOptions): Promise<ColyseusConnection> {
    const conn = new ColyseusConnection(options);
    const client = new Client(serverUrl());
    conn.attach(await client.create(ROOM_NAME, options));
    return conn;
  }

  static async join(code: string, options: JoinOptions): Promise<ColyseusConnection> {
    const conn = new ColyseusConnection(options);
    const client = new Client(serverUrl());
    conn.attach(await client.joinById(code.trim().toUpperCase(), options));
    return conn;
  }

  static async resume(saved: SavedSession): Promise<ColyseusConnection | null> {
    const conn = new ColyseusConnection({ nickname: saved.nickname, avatar: saved.avatar, reconnectToken: saved.reconnectToken });
    try {
      // O token guardado é o do jogo (não o do Colyseus): o servidor o reconhece em onJoin
      // e devolve o mesmo jogador, sem criar um novo.
      const client = new Client(serverUrl());
      conn.attach(await client.joinById(saved.code.trim().toUpperCase(), conn.joinOptions));
      return conn;
    } catch {
      removeSession(saved.playerId);
      return null;
    }
  }

  private attach(room: Room): void {
    this.room = room;
    this.patch({ status: "open" });

    room.onMessage("state", (msg: { state: PublicRoomState; serverNow: number }) => {
      this.patch({ state: msg.state, clockOffset: msg.serverNow - Date.now() });
    });
    room.onMessage("welcome", (msg: { playerId: string; reconnectToken: string }) => {
      this.patch({ playerId: msg.playerId });
      const code = this.snapshot.state?.code ?? room.roomId;
      saveSession({
        code,
        playerId: msg.playerId,
        reconnectToken: msg.reconnectToken,
        nickname: this.joinOptions.nickname,
        avatar: this.joinOptions.avatar,
      });
    });
    room.onMessage("djPlay", (msg: DjPlayCommand) => this.emit("djPlay", msg));
    room.onMessage("djStop", (msg: { round: number }) => this.emit("djStop", msg));
    room.onMessage("guessAck", (msg: { accepted: boolean }) => this.emit("guessAck", msg));
    room.onMessage("error", (msg: { code: ErrorCode; message: string }) => {
      this.patch({ lastError: { code: msg.code, message: msg.message, at: Date.now() } });
    });
    room.onLeave(() => {
      if (this.leaving) {
        this.patch({ status: "closed" });
        return;
      }
      this.patch({ status: "reconnecting" });
      void this.tryReconnect(0);
    });
  }

  /** Cai a conexão: tenta voltar com o token por até ~60 s (o servidor segura a vaga). */
  private async tryReconnect(attempt: number): Promise<void> {
    const token = this.room?.reconnectionToken;
    if (this.leaving || !token || attempt > 12) {
      this.patch({ status: "closed" });
      return;
    }
    try {
      const client = new Client(serverUrl());
      this.attach(await client.reconnect(token));
    } catch {
      setTimeout(() => void this.tryReconnect(attempt + 1), 5000);
    }
  }

  send<T extends ClientMessageType>(type: T, body: ClientMessages[T]): void {
    this.room?.send(type, body);
  }

  leave(): void {
    this.leaving = true;
    removeSession(this.snapshot.playerId);
    void this.room?.leave(true);
  }
}
