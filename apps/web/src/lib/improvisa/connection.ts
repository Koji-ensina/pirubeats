"use client";

import { useSyncExternalStore } from "react";
import { Client, type Room } from "@colyseus/sdk";
import { IMPROVISA_ROOM, type ClientMessages, type ClientMessageType, type JoinOptions, type PublicRoomState, type ServerMessages, type WritingTask } from "@cronobeat/improvisa";
import { serverHttpUrl, serverUrl } from "@/lib/connection";

export type ConnStatus = "connecting" | "open" | "reconnecting" | "closed";

export interface Snapshot {
  status: ConnStatus;
  state: PublicRoomState | null;
  playerId: string | null;
  /** Tarefa privada de criação de slide (só celulares de jogadores). */
  task: WritingTask | null;
  /** serverNow - Date.now() quando o último estado chegou (para os cronômetros). */
  clockOffset: number;
  /** Último erro enviado pelo servidor (para um aviso curto). */
  lastError: { message: string; at: number } | null;
}

const EMPTY: Snapshot = { status: "connecting", state: null, playerId: null, task: null, clockOffset: 0, lastError: null };

/* ------------------------------------------------------------------ */
/* Lugar guardado no navegador (para voltar depois de recarregar).      */
/* ------------------------------------------------------------------ */

export interface SavedSeat {
  code: string;
  token: string;
  nickname?: string;
  avatar?: string;
}

const seatKey = (key: string) => `improvisa.seat.${key}`;

export function loadSeat(key: string): SavedSeat | null {
  try {
    const raw = window.localStorage.getItem(seatKey(key));
    return raw ? (JSON.parse(raw) as SavedSeat) : null;
  } catch {
    return null;
  }
}

function saveSeat(key: string, seat: SavedSeat): void {
  try {
    window.localStorage.setItem(seatKey(key), JSON.stringify(seat));
  } catch {
    /* ignorado */
  }
}

export function removeSeat(key: string): void {
  try {
    window.localStorage.removeItem(seatKey(key));
  } catch {
    /* ignorado */
  }
}

/* ------------------------------------------------------------------ */
/* Erros em português                                                   */
/* ------------------------------------------------------------------ */

export function friendlyError(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err ?? "");
  if (/not found|no rooms|locked|invalid.*room|room.*invalid/i.test(msg)) return "Não achei essa sala. Confira o código.";
  if (/failed to fetch|network|econnrefused|timeout|closed unexpectedly|websocket/i.test(msg) || !msg) {
    return "Não consegui falar com o servidor. Confira a internet e tente de novo (ele pode demorar ~1 min para acordar).";
  }
  return msg;
}

/** Confere se a sala existe (e já acorda o servidor no plano gratuito). */
export async function roomExists(code: string): Promise<boolean | "unreachable"> {
  try {
    const res = await fetch(`${serverHttpUrl()}/improvisa/rooms/${encodeURIComponent(code)}`, { cache: "no-store" });
    if (res.status === 404) return false;
    return res.ok ? true : "unreachable";
  } catch {
    return "unreachable";
  }
}

/** Só cutuca o servidor para ele acordar enquanto a pessoa lê a página. */
export function wakeServer(): void {
  fetch(`${serverHttpUrl()}/health`, { cache: "no-store" }).catch(() => {});
}

/* ------------------------------------------------------------------ */
/* Conexão                                                              */
/* ------------------------------------------------------------------ */

type Role = "tv" | "player";

/**
 * Conexão com a sala do Improvisa. O estado vem pela mensagem `state` (JSON simples).
 * Guarda o lugar no navegador (`seatKey`) para voltar à mesma sala ao recarregar.
 */
export class ImprovisaConnection {
  private snapshot: Snapshot = EMPTY;
  private listeners = new Set<() => void>();
  private room: Room | null = null;
  private leaving = false;
  private token = "";

  private constructor(
    private readonly role: Role,
    private readonly seatKeyName: string,
    private readonly options: JoinOptions,
  ) {}

  /** A TV cria uma sala nova. */
  static async createTv(): Promise<ImprovisaConnection> {
    const conn = new ImprovisaConnection("tv", "tv", { role: "tv", mode: "role" });
    conn.attach(await new Client(serverUrl()).create(IMPROVISA_ROOM, conn.options));
    return conn;
  }

  /** A TV volta para a sala em que estava (recarregou a página). Devolve null se a sala não existe mais. */
  static async resumeTv(seat: SavedSeat): Promise<ImprovisaConnection | null> {
    const conn = new ImprovisaConnection("tv", "tv", { role: "tv", reconnectToken: seat.token });
    try {
      conn.attach(await new Client(serverUrl()).joinById(seat.code, conn.options));
      return conn;
    } catch {
      removeSeat("tv");
      return null;
    }
  }

  /** Celular entra numa sala pelo código. */
  static async joinPlayer(code: string, profile: { nickname: string; avatar: string }): Promise<ImprovisaConnection> {
    const conn = new ImprovisaConnection("player", code, { role: "player", ...profile });
    conn.attach(await new Client(serverUrl()).joinById(code, conn.options));
    return conn;
  }

  /** Celular volta para a sala em que estava. Devolve null se não der (sala acabou, token vencido). */
  static async resumePlayer(seat: SavedSeat): Promise<ImprovisaConnection | null> {
    const conn = new ImprovisaConnection("player", seat.code, {
      role: "player",
      nickname: seat.nickname,
      avatar: seat.avatar,
      reconnectToken: seat.token,
    });
    try {
      conn.attach(await new Client(serverUrl()).joinById(seat.code, conn.options));
      return conn;
    } catch {
      removeSeat(seat.code);
      return null;
    }
  }

  getSnapshot = (): Snapshot => this.snapshot;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  private patch(p: Partial<Snapshot>) {
    this.snapshot = { ...this.snapshot, ...p };
    for (const l of this.listeners) l();
  }

  private attach(room: Room) {
    this.room = room;
    this.patch({ status: "open" });
    room.onMessage("state", (msg: ServerMessages["state"]) => this.patch({ state: msg.state, clockOffset: msg.serverNow - Date.now() }));
    room.onMessage("task", (task: ServerMessages["task"]) => this.patch({ task }));
    room.onMessage("welcome", (msg: ServerMessages["welcome"]) => {
      this.token = msg.reconnectToken;
      this.patch({ playerId: msg.playerId ?? null });
      saveSeat(this.seatKeyName, {
        code: room.roomId,
        token: msg.reconnectToken,
        nickname: this.options.nickname,
        avatar: this.options.avatar,
      });
    });
    room.onMessage("error", (msg: ServerMessages["error"]) => this.patch({ lastError: { message: msg.message, at: Date.now() } }));
    room.onLeave(() => {
      if (this.leaving) {
        this.patch({ status: "closed" });
        return;
      }
      this.patch({ status: "reconnecting" });
      void this.tryReconnect(0);
    });
  }

  /** Caiu a conexão: tenta voltar por até ~1 min (o servidor segura o lugar). */
  private async tryReconnect(attempt: number): Promise<void> {
    const token = this.room?.reconnectionToken;
    if (this.leaving || !token || attempt > 12) {
      this.patch({ status: "closed" });
      return;
    }
    try {
      this.attach(await new Client(serverUrl()).reconnect(token));
    } catch {
      setTimeout(() => void this.tryReconnect(attempt + 1), 5000);
    }
  }

  send<T extends ClientMessageType>(type: T, body: ClientMessages[T]): void {
    this.room?.send(type, body);
  }

  /** Sai da sala de vez e esquece o lugar guardado (só se ainda for o desta conexão). */
  leave(): void {
    this.leaving = true;
    if (loadSeat(this.seatKeyName)?.token === this.token) removeSeat(this.seatKeyName);
    void this.room?.leave(true);
  }
}

/** Assina o estado de uma conexão (ou de nenhuma, enquanto ela ainda está abrindo). */
export function useConnection(conn: ImprovisaConnection | null): Snapshot {
  return useSyncExternalStore(
    conn ? conn.subscribe : subscribeNothing,
    conn ? conn.getSnapshot : getEmpty,
    getEmpty,
  );
}
const subscribeNothing = () => () => {};
const getEmpty = () => EMPTY;
