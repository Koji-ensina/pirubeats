/**
 * ÚNICO ponto de contato do site com o servidor de salas.
 *
 * - `GameConnection` é a interface que as telas usam (estado, playerId, send, eventos).
 * - Duas implementações: Colyseus real (`colyseusConnection.ts`) e MOCK em memória (`mockConnection.ts`),
 *   escolhida com `?mock=1` (a escolha fica guardada na sessão do navegador).
 * - Como o código curto da sala vira uma sala Colyseus ainda não está definido: tudo isso está
 *   isolado em `joinRoom` / `createRoom` abaixo e em `colyseusConnection.ts`.
 */
import { DEFAULT_SERVER_PORT } from "@cronobeat/shared";
import type {
  ClientMessages,
  ClientMessageType,
  DjPlayCommand,
  ErrorCode,
  JoinOptions,
  PublicRoomState,
} from "@cronobeat/shared";

export type ConnectionStatus = "connecting" | "open" | "reconnecting" | "closed";

export interface ConnectionSnapshot {
  status: ConnectionStatus;
  state: PublicRoomState | null;
  playerId: string | null;
  /** serverNow - Date.now() no momento em que o último estado chegou. */
  clockOffset: number;
  /** Último erro enviado pelo servidor (para exibir um aviso curto). */
  lastError: { code: ErrorCode; message: string; at: number } | null;
}

/** Eventos pontuais (não fazem parte do estado). */
export interface ConnectionEvents {
  djPlay: DjPlayCommand;
  djStop: { round: number };
  guessAck: { accepted: boolean };
}

export interface GameConnection {
  readonly kind: "colyseus" | "mock";
  getSnapshot(): ConnectionSnapshot;
  subscribe(listener: () => void): () => void;
  send<T extends ClientMessageType>(type: T, body: ClientMessages[T]): void;
  on<E extends keyof ConnectionEvents>(event: E, handler: (payload: ConnectionEvents[E]) => void): () => void;
  /** Sai da sala de vez (esquece a sessão guardada). */
  leave(): void;
}

/** Implementação base: guarda o snapshot e os ouvintes. As duas conexões estendem esta classe. */
export abstract class BaseConnection implements GameConnection {
  abstract readonly kind: "colyseus" | "mock";
  protected snapshot: ConnectionSnapshot = {
    status: "connecting",
    state: null,
    playerId: null,
    clockOffset: 0,
    lastError: null,
  };
  private listeners = new Set<() => void>();
  private handlers: { [E in keyof ConnectionEvents]: Set<(p: ConnectionEvents[E]) => void> } = {
    djPlay: new Set(),
    djStop: new Set(),
    guessAck: new Set(),
  };

  getSnapshot = (): ConnectionSnapshot => this.snapshot;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  on<E extends keyof ConnectionEvents>(event: E, handler: (payload: ConnectionEvents[E]) => void): () => void {
    const set = this.handlers[event] as Set<(p: ConnectionEvents[E]) => void>;
    set.add(handler);
    return () => set.delete(handler);
  }

  protected emit<E extends keyof ConnectionEvents>(event: E, payload: ConnectionEvents[E]): void {
    for (const h of [...(this.handlers[event] as Set<(p: ConnectionEvents[E]) => void>)]) h(payload);
  }

  protected patch(partial: Partial<ConnectionSnapshot>): void {
    this.snapshot = { ...this.snapshot, ...partial };
    for (const l of [...this.listeners]) l();
  }

  abstract send<T extends ClientMessageType>(type: T, body: ClientMessages[T]): void;
  abstract leave(): void;
}

/* ------------------------------------------------------------------ */
/* Sessão guardada para reconectar depois de recarregar a página.      */
/* ------------------------------------------------------------------ */

export interface SavedSession {
  code: string;
  playerId: string;
  reconnectToken: string;
  nickname: string;
  avatar: string;
}

const SESSION_KEY = "cronobeat.session";
const MOCK_KEY = "cronobeat.mock";

export function loadSession(): SavedSession | null {
  try {
    const raw = window.localStorage.getItem(SESSION_KEY);
    return raw ? (JSON.parse(raw) as SavedSession) : null;
  } catch {
    return null;
  }
}

export function saveSession(s: SavedSession): void {
  try {
    window.localStorage.setItem(SESSION_KEY, JSON.stringify(s));
  } catch {
    /* armazenamento indisponível: seguimos sem reconexão */
  }
}

export function clearSession(): void {
  try {
    window.localStorage.removeItem(SESSION_KEY);
  } catch {
    /* ignorado */
  }
}

/** `?mock=1` liga o servidor falso; `?mock=0` desliga. Fica guardado na aba. */
export function isMockEnabled(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const q = new URLSearchParams(window.location.search).get("mock");
    if (q === "1") window.sessionStorage.setItem(MOCK_KEY, "1");
    if (q === "0") window.sessionStorage.removeItem(MOCK_KEY);
    if (new URLSearchParams(window.location.search).get("fast") === "1") window.sessionStorage.setItem("cronobeat.mockfast", "1");
    if (new URLSearchParams(window.location.search).get("yt") === "1") window.sessionStorage.setItem("cronobeat.mockyt", "1");
    return window.sessionStorage.getItem(MOCK_KEY) === "1";
  } catch {
    return false;
  }
}

/**
 * Endereço do servidor de salas. Sem NEXT_PUBLIC_SERVER_URL, usa o mesmo host em que o site foi
 * aberto, na porta 2567: assim, abrindo http://192.168.0.10:3000 no celular, o site fala com
 * ws://192.168.0.10:2567 sem configurar nada (teste na rede de casa).
 */
export function serverUrl(): string {
  if (process.env.NEXT_PUBLIC_SERVER_URL) return process.env.NEXT_PUBLIC_SERVER_URL;
  if (typeof window === "undefined") return `ws://localhost:${DEFAULT_SERVER_PORT}`;
  const proto = window.location.protocol === "https:" ? "wss" : "ws";
  return `${proto}://${window.location.hostname}:${DEFAULT_SERVER_PORT}`;
}

/** Endereço HTTP do mesmo servidor (para GET /decks etc.). */
export function serverHttpUrl(): string {
  return serverUrl().replace(/^ws/, "http");
}

/* ------------------------------------------------------------------ */
/* Fábricas (importação dinâmica: o mock não pesa no modo real).       */
/* ------------------------------------------------------------------ */

export async function createRoom(options: JoinOptions): Promise<GameConnection> {
  if (isMockEnabled()) {
    const { MockConnection } = await import("./mockConnection");
    return MockConnection.create(options);
  }
  const { ColyseusConnection } = await import("./colyseusConnection");
  return ColyseusConnection.create(options);
}

export async function joinRoom(code: string, options: JoinOptions): Promise<GameConnection> {
  if (isMockEnabled()) {
    const { MockConnection } = await import("./mockConnection");
    return MockConnection.join(code, options);
  }
  const { ColyseusConnection } = await import("./colyseusConnection");
  return ColyseusConnection.join(code, options);
}

/** Tenta retomar a sessão guardada (recarregou a página). Devolve null se não der. */
export async function resumeRoom(saved: SavedSession): Promise<GameConnection | null> {
  if (isMockEnabled()) return null; // o mock vive na memória da página: some ao recarregar
  const { ColyseusConnection } = await import("./colyseusConnection");
  return ColyseusConnection.resume(saved);
}
