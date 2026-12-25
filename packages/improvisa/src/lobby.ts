import { hasBadWords } from "./moderation";
import { LIMITS, type ErrorCode, type GameMode, type PublicPlayer, type PublicRoomState } from "./types";

/** Funções puras do lobby: recebem um estado e devolvem outro (nunca alteram o original). */

export function createRoomState(code: string, mode: GameMode = "role"): PublicRoomState {
  return {
    code,
    mode,
    phase: "lobby",
    players: [],
    tvConnected: false,
    minPlayers: LIMITS.minPlayers,
    maxPlayers: LIMITS.maxPlayers,
    ready: [],
    phaseEndsAt: null,
    genreVote: null,
    roulette: null,
    genre: null,
    writing: null,
    order: [],
    presentation: null,
    feed: [],
    rating: null,
    results: null,
  };
}

/** Tira espaços sobrando e caracteres de controle; limita o tamanho. */
export function cleanNickname(raw: unknown): string {
  const text = typeof raw === "string" ? raw : "";
  return text
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, LIMITS.nicknameMax)
    .trim();
}

export type JoinResult = { ok: true; state: PublicRoomState } | { ok: false; code: ErrorCode; message: string };

export function addPlayer(state: PublicRoomState, player: { id: string; nickname: unknown; avatar: unknown }): JoinResult {
  const nickname = cleanNickname(player.nickname);
  if (!nickname) return { ok: false, code: "nickname_invalid", message: "Escolha um apelido." };
  if (hasBadWords(nickname)) return { ok: false, code: "nickname_invalid", message: "Esse apelido não pode. Escolha outro." };
  if (state.phase !== "lobby") return { ok: false, code: "game_started", message: "A partida já começou. Espere a próxima." };
  if (state.players.length >= state.maxPlayers) {
    return { ok: false, code: "room_full", message: `A sala já tem ${state.maxPlayers} jogadores.` };
  }
  if (state.players.some((p) => p.nickname.toLowerCase() === nickname.toLowerCase())) {
    return { ok: false, code: "nickname_taken", message: "Já tem alguém com esse apelido na sala." };
  }
  const avatar = typeof player.avatar === "string" && player.avatar.trim() ? Array.from(player.avatar.trim()).slice(0, 4).join("") : "🙂";
  const added: PublicPlayer = { id: player.id, nickname, avatar, connected: true };
  return { ok: true, state: { ...state, players: [...state.players, added] } };
}

export function setPlayerConnected(state: PublicRoomState, id: string, connected: boolean): PublicRoomState {
  if (!state.players.some((p) => p.id === id)) return state;
  return { ...state, players: state.players.map((p) => (p.id === id ? { ...p, connected } : p)) };
}

export function removePlayer(state: PublicRoomState, id: string): PublicRoomState {
  if (!state.players.some((p) => p.id === id)) return state;
  return { ...state, players: state.players.filter((p) => p.id !== id), ready: state.ready.filter((r) => r !== id) };
}

export function setTvConnected(state: PublicRoomState, connected: boolean): PublicRoomState {
  return state.tvConnected === connected ? state : { ...state, tvConnected: connected };
}

/** Quantos jogadores ainda faltam para dar para começar (0 = já dá). */
export function missingPlayers(state: PublicRoomState): number {
  return Math.max(0, state.minPlayers - state.players.filter((p) => p.connected).length);
}
