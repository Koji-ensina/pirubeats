/**
 * Mensagens trocadas entre navegador e servidor de salas (Colyseus).
 * Nome da sala no Colyseus: ROOM_NAME. O estado público sincronizado tem o formato PublicRoomState.
 */
import type { AudioSource, PublicRoomState, RoomConfig } from "./types";

export const ROOM_NAME = "cronobeat";
export const DEFAULT_SERVER_PORT = 2567;
/** Servidor: pacote "colyseus"; site: pacote "@colyseus/sdk". Mesma versão menor nos dois. */
export const COLYSEUS_VERSION = "0.18";

/** Opções ao criar/entrar na sala (client.create / client.joinById). O roomId do Colyseus é o próprio código de 4 letras da sala. */
export interface JoinOptions {
  nickname: string;
  avatar: string;
  /** Só quem cria a sala: configuração inicial. */
  config?: Partial<RoomConfig>;
  /** Token de reconexão guardado no navegador. */
  reconnectToken?: string;
}

/** Navegador -> servidor. Tipo da mensagem = chave; corpo = valor. */
export interface ClientMessages {
  /** DJ: muda configuração no lobby. */
  configure: Partial<RoomConfig>;
  /** DJ, no lobby: passa o posto de DJ para outro jogador. */
  passDj: { to: string };
  /** DJ: começa a partida (também é o toque que libera o áudio no celular dele). */
  start: Record<string, never>;
  /** Jogador da vez (classic) ou qualquer um (together): posição na linha do tempo, 0..timeline.length. */
  place: { slot: number };
  /** beforeAfter: resposta em relação ao ano de referência. */
  answerBeforeAfter: { answer: "before" | "after" };
  /** Palpite opcional de artista/título para ganhar ficha. */
  guess: { artist?: string; title?: string };
  /** Na fase challenge: apostar 1 ficha em outra posição da linha do tempo do jogador da vez. */
  challenge: { slot: number };
  /** Jogador da vez: gastar 1 ficha para trocar a música. */
  skip: Record<string, never>;
  /** Jogador da vez: gastar 3 fichas para ficar com a carta sem adivinhar. */
  buy: Record<string, never>;
  /** DJ: avança da revelação para a próxima rodada. */
  next: Record<string, never>;
  /** DJ: a música não tocou (vídeo bloqueado/fora do ar); sortear outra sem custo. */
  skipBroken: { reason: string };
  /** DJ: informa se o player está tocando (para mostrar "toque para ouvir" se bloqueado). */
  playback: { status: "playing" | "paused" | "blocked" | "error" };
  /** Qualquer um na revelação: "esse ano está errado". */
  reportYear: { songId: string; note?: string };
  /** DJ: jogar de novo com os mesmos jogadores. */
  rematch: Record<string, never>;
}

export type ClientMessageType = keyof ClientMessages;

/**
 * Servidor -> SOMENTE o celular do DJ, a cada rodada.
 * É a única mensagem que carrega dados da música antes da revelação.
 */
export interface DjPlayCommand {
  round: number;
  source: AudioSource;
  /** source = youtube */
  youtubeId?: string;
  startSeconds?: number;
  /** source = youtube: vídeo alternativo para tentar se o principal não puder ser embutido. */
  youtubeAltId?: string;
  /** source = deezer: URL fresca da prévia de 30 s (buscada pelo servidor na hora). */
  previewUrl?: string;
  /** Mostrado no painel do DJ só quando source = youtube (nas rodadas dos outros). */
  nowPlaying?: { artist: string; title: string };
}

/** Servidor -> navegador(es). */
export interface ServerMessages {
  /**
   * Estado público completo, enviado a todos a cada mudança e a quem (re)entra.
   * Optamos por JSON simples em vez do schema do Colyseus: poucos jogadores, payload pequeno,
   * e o site não depende de classes do servidor. serverNow permite corrigir o relógio local
   * para exibir o cronômetro (phaseEndsAt).
   */
  state: { state: PublicRoomState; serverNow: number };
  /** Só para o DJ. */
  djPlay: DjPlayCommand;
  /** Só para o DJ: parar o som (fim da rodada, pular). */
  djStop: { round: number };
  /** Para quem enviou uma mensagem inválida. */
  error: { code: ErrorCode; message: string };
  /** Para quem palpitou: accepted = acertou artista E título (a ficha só entra na revelação). */
  guessAck: { accepted: boolean };
  /** Para o próprio jogador ao entrar: token para reconectar. */
  welcome: { playerId: string; reconnectToken: string };
}

export type ServerMessageType = keyof ServerMessages;

export type ErrorCode =
  | "not_dj"
  | "not_your_turn"
  | "wrong_phase"
  | "invalid_slot"
  | "not_enough_tokens"
  | "dj_blocked"
  | "already_acted"
  | "room_full"
  | "not_enough_players"
  | "bad_request";
