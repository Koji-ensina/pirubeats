import type {
  AudioSource,
  DjPlayCommand,
  ErrorCode,
  GameMode,
  Phase,
  RevealInfo,
  RevealedCard,
  RoomConfig,
  Song,
} from "@cronobeat/shared";

/** Jogador com tudo que o engine precisa (o estado público é uma projeção disto). */
export interface EnginePlayer {
  id: string;
  nickname: string;
  avatar: string;
  connected: boolean;
  /** Momento (ms) em que caiu; ausente se conectado. */
  disconnectedAt?: number;
  tokens: number;
  timeline: RevealedCard[];
}

export interface ChallengeEntry {
  playerId: string;
  slot: number;
}

export interface PlacementEntry {
  playerId: string;
  slot: number;
}

export interface AnswerEntry {
  playerId: string;
  answer: "before" | "after";
}

export interface GuessEntry {
  playerId: string;
  correct: boolean;
}

/** Rodada em andamento. PRIVADO: contém a música. */
export interface RoundState {
  number: number;
  mode: GameMode;
  song: Song;
  source: AudioSource;
  /** Identifica cada comando djPlay emitido (muda a cada troca de música). */
  playSeq: number;
  /** Quem recebeu nowPlaying (título) nesta música: não pode desafiar nem palpitar. */
  titleSeenBy: string[];
  /** classic */
  activePlayerId?: string;
  pendingSlot?: number;
  bought?: boolean;
  timedOut?: boolean;
  challenges: ChallengeEntry[];
  /** together: em ordem de chegada. */
  placements: PlacementEntry[];
  /** beforeAfter */
  referenceYear?: number;
  answers: AnswerEntry[];
  guesses: GuessEntry[];
  /** Fichas gastas na rodada, por jogador. */
  spent: Record<string, number>;
  /** Preenchido ao entrar na fase reveal. */
  reveal?: RevealInfo;
}

export type EndReason = "target" | "deckExhausted";

/** Estado privado completo da partida. Só JSON simples (pode ser clonado/serializado). */
export interface GameState {
  code: string;
  phase: Phase;
  config: RoomConfig;
  players: EnginePlayer[];
  turnOrder: string[];
  djId?: string;
  /** Músicas ainda não sorteadas (topo = índice 0). */
  deck: Song[];
  round?: RoundState;
  roundNumber: number;
  /** Último jogador da vez no modo classic (para girar a vez). */
  lastActiveId?: string;
  phaseEndsAt?: number;
  /** Quando o DJ está desconectado, o cronômetro fica parado com este restante. */
  pausedRemainingMs?: number;
  /** Momento em que o DJ caiu (troca de DJ após djHandoverMs). */
  djDisconnectedAt?: number;
  winnerId?: string;
  endReason?: EndReason;
  /** Estado do gerador pseudoaleatório. */
  rngSeed: number;
  /** Contador global de comandos djPlay. */
  playSeq: number;
}

export type EngineAction =
  | { type: "join"; playerId: string; nickname: string; avatar: string }
  /** Caiu (ainda pode voltar). */
  | { type: "disconnect"; playerId: string }
  /** Voltou (Colyseus reconnect ou reconnectToken). */
  | { type: "reconnect"; playerId: string }
  /** Saiu de vez (saída voluntária ou prazo de reconexão vencido). */
  | { type: "leave"; playerId: string }
  | { type: "configure"; playerId: string; config: Partial<RoomConfig> }
  /** DJ, só no lobby: passa o posto de DJ para outro jogador conectado. */
  | { type: "passDj"; playerId: string; to: string }
  /** O servidor resolve o baralho (config.deckId) e passa as músicas. */
  | { type: "start"; playerId: string; songs: Song[] }
  | { type: "place"; playerId: string; slot: number }
  | { type: "answerBeforeAfter"; playerId: string; answer: "before" | "after" }
  | { type: "guess"; playerId: string; artist?: string; title?: string }
  | { type: "challenge"; playerId: string; slot: number }
  | { type: "skip"; playerId: string }
  | { type: "buy"; playerId: string }
  | { type: "next"; playerId: string }
  | { type: "skipBroken"; playerId: string; reason?: string }
  | { type: "playback"; playerId: string; status: "playing" | "paused" | "blocked" | "error" }
  | { type: "reportYear"; playerId: string; songId: string; note?: string }
  | { type: "rematch"; playerId: string }
  /** Servidor: não achou prévia do Deezer para o comando playSeq; sortear outra. */
  | { type: "mediaUnavailable"; playSeq: number };

export type EngineEffect =
  | {
      type: "djPlay";
      to: string;
      playSeq: number;
      command: DjPlayCommand;
      /** Para o servidor buscar a URL fresca quando command.source = "deezer". */
      deezerId?: number;
    }
  | { type: "djStop"; to: string; round: number }
  | { type: "error"; to: string; code: ErrorCode; message: string }
  | { type: "guessAck"; to: string; accepted: boolean }
  | {
      type: "yearReport";
      playerId: string;
      songId: string;
      note?: string;
      card?: RevealedCard;
    }
  | { type: "playback"; playerId: string; status: string };

export interface EngineResult {
  state: GameState;
  effects: EngineEffect[];
}
