/** Contrato do jogo "Improvisa" (apresentação surpresa): tipos e protocolo entre site e servidor. */

/** Nome da sala no Colyseus. */
export const IMPROVISA_ROOM = "improvisa";

/**
 * Modos de jogo. Só "role" (TV na sala + celulares) está implementado;
 * "casa" (online, cada um na sua casa) e a câmera ficam para depois.
 */
export type GameMode = "role";

/** Fases da partida. Por enquanto só o lobby; as próximas entram aqui. */
export type ImprovisaPhase = "lobby";

export const LIMITS = {
  minPlayers: 3,
  maxPlayers: 12,
  nicknameMax: 16,
} as const;

export interface PublicPlayer {
  id: string;
  nickname: string;
  avatar: string;
  connected: boolean;
}

/** Estado que todos (TV e celulares) recebem. Não carrega nada escondido. */
export interface PublicRoomState {
  code: string;
  mode: GameMode;
  phase: ImprovisaPhase;
  players: PublicPlayer[];
  tvConnected: boolean;
  minPlayers: number;
  maxPlayers: number;
}

export type ErrorCode = "bad_request" | "room_full" | "nickname_taken" | "nickname_invalid" | "tv_taken";

/** Opções ao criar/entrar na sala. A TV cria; os celulares entram pelo código. */
export interface JoinOptions {
  role: "tv" | "player";
  mode?: GameMode;
  nickname?: string;
  avatar?: string;
  /** Token guardado no navegador para voltar ao mesmo lugar depois de recarregar. */
  reconnectToken?: string;
}

/** Navegador -> servidor. Ainda vazio: o lobby só precisa de entrar e sair. */
export interface ClientMessages {
  ping: Record<string, never>;
}

export type ClientMessageType = keyof ClientMessages;

/** Servidor -> navegador. */
export interface ServerMessages {
  state: { state: PublicRoomState; serverNow: number };
  welcome: { role: "tv" | "player"; playerId?: string; reconnectToken: string };
  error: { code: ErrorCode; message: string };
}
