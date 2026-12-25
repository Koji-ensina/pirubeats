/** Contrato do jogo "Improvisa" (apresentação surpresa): tipos e protocolo entre site e servidor. */
import type { GenreOption } from "./genres";

/** Nome da sala no Colyseus. */
export const IMPROVISA_ROOM = "improvisa";

/**
 * Modos de jogo. Só "role" (TV na sala + celulares) está implementado;
 * "casa" (online, cada um na sua casa) e a câmera ficam para depois.
 */
export type GameMode = "role";

/**
 * Fases da partida:
 * lobby → genreVote (votação do gênero) → roulette (sorteio) → writing (slides em corrente, em rodadas)
 * → intro (apresentador e assistente da vez) → presenting (slides um a um) → rating (plateia dá estrelas) → … → ended (resultado).
 */
export type ImprovisaPhase = "lobby" | "genreVote" | "roulette" | "writing" | "intro" | "presenting" | "rating" | "ended";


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

export interface Slide {
  title: string;
  caption: string;
  emoji: string;
  authorId: string;
}

export const SLIDE_LIMITS = { title: 40, caption: 90 } as const;

/** Chat da live: mensagens, reações, chuva de emojis e "espectadores fantasmas" do sistema. */
export const CHAT = {
  textMax: 80,
  feedSize: 40,
  /** Reações rápidas permitidas. */
  reactions: ["😂", "🔥", "👏", "💀", "❤️", "🤯"],
  /** Emojis da chuva (caos). */
  rain: ["🎉", "🍕", "💩", "🦆", "🔥", "🌈", "👻", "🐸"],
} as const;

export type FeedKind = "chat" | "ghost" | "reaction" | "rain" | "system";

export interface FeedItem {
  /** Cresce a cada item: a TV usa para saber o que é novo. */
  id: number;
  kind: FeedKind;
  /** Quem falou (apelido). Para fantasmas, o nome inventado. */
  name: string;
  avatar: string;
  text: string;
  /** Relógio do servidor. */
  at: number;
}

export const RATING = { minStars: 1, maxStars: 5 } as const;

/** Avaliação de uma apresentação: o que a plateia vê depois que o último slide passou. */
export interface RatingPublic {
  deckIndex: number;
  presenterId: string;
  /** Os slides da apresentação (já foram mostrados), com o autor de cada um. */
  slides: Slide[];
  /** Índice do slide da rodada da virada e o destino sorteado (já pode ser revelado). */
  pivotSlide: number;
  pivot: string;
  /** Quem já votou (não em quê). */
  voted: string[];
}

export interface RankedPresentation {
  presenterId: string;
  deckIndex: number;
  /** Média de estrelas (0 quando ninguém votou). */
  avg: number;
  votes: number;
}

/** Uma apresentação inteira revelada: tema, destino da virada e cada slide com seu autor. */
export interface ChainPublic {
  ownerId: string;
  theme: string;
  pivot: string;
  pivotSlide: number;
  slides: Slide[];
}

export interface ResultsPublic {
  /** Apresentações da melhor para a pior. */
  ranking: RankedPresentation[];
  bestSlide: { slide: Slide; ownerId: string; picks: number } | null;
  bestPivot: { slide: Slide; ownerId: string; destination: string; yes: number } | null;
  /** Todas as apresentações, na ordem em que aconteceram (revelação da corrente). */
  chains: ChainPublic[];
}

/** Ferramentas de caos da plateia. */
export type ChaosKind = "pin" | "rain" | "back";

export interface PinnedQuestion {
  text: string;
  by: string;
  until: number;
}

export interface PresentationPublic {
  /** Qual apresentação da partida (0 = primeira). */
  deckIndex: number;
  decks: number;
  presenterId: string;
  assistantId: string;
  slideIndex: number;
  slideCount: number;
  /** Só o slide da vez: os próximos nunca saem do servidor antes da hora. Null durante a abertura. */
  slide: Slide | null;
  /** Duração de cada slide (ms). */
  slideMs: number;
  /** Quando o slide da vez avança sozinho (relógio do servidor). */
  slideEndsAt: number | null;
  /** A partir de quando o assistente e a plateia podem adiantar o slide. */
  canAdvanceAt: number | null;
  skipVotes: string[];
  skipNeeded: number;
  /** Pergunta fixada pela plateia no alto da TV (caos). */
  pinned: PinnedQuestion | null;
}

/** Estado que todos (TV e celulares) recebem. Nunca carrega slides que ainda não foram mostrados. */
export interface PublicRoomState {
  code: string;
  mode: GameMode;
  phase: ImprovisaPhase;
  players: PublicPlayer[];
  tvConnected: boolean;
  minPlayers: number;
  maxPlayers: number;
  /** lobby: quem já apertou "Pronto". */
  ready: string[];
  /** Fim da fase atual (ms, relógio do servidor), quando ela tem prazo. */
  phaseEndsAt: number | null;
  /** genreVote: opções e QUEM já votou (não em quê). */
  genreVote: { options: GenreOption[]; voted: string[] } | null;
  /** roulette: os candidatos (mais votados), o vencedor e a contagem de votos. */
  roulette: { candidates: GenreOption[]; winnerId: string; counts: Record<string, number> } | null;
  genre: GenreOption | null;
  /** writing: rodada atual, quem já entregou e se já é a "última chamada" (prazo encurtado). */
  writing: { round: number; rounds: number; submitted: string[]; lastCall: boolean } | null;
  /** Ordem das apresentações (id de quem apresenta). Vazio até o fim da criação. */
  order: string[];
  presentation: PresentationPublic | null;
  /** Últimas mensagens e reações do chat da live. */
  feed: FeedItem[];
  /** rating: a apresentação que acabou de terminar. */
  rating: RatingPublic | null;
  /** ended: prêmios e revelação das correntes. */
  results: ResultsPublic | null;
}

export type ErrorCode =
  | "bad_request"
  | "room_full"
  | "nickname_taken"
  | "nickname_invalid"
  | "tv_taken"
  | "game_started"
  | "not_allowed";

/** Tarefa privada de criação: só o autor da vez a recebe. */
export interface WritingTask {
  round: number;
  rounds: number;
  /** open = abrir o tema; continue = seguir a história; pivot = virar para o destino; close = fechar. */
  step: "open" | "continue" | "pivot" | "close";
  /** Dono do deck (quem vai apresentar). */
  deckOwnerId: string;
  /** Rodada 1: o tema sorteado para começar. */
  theme: string | null;
  /** Rodada da virada: o assunto para onde a história precisa virar. */
  pivot: string | null;
  /** Rodadas seguintes: o slide anterior, para continuar a história. */
  previous: Slide | null;
  genre: GenreOption;
  endsAt: number;
}

/** Opções ao criar/entrar na sala. A TV cria; os celulares entram pelo código. */
export interface JoinOptions {
  role: "tv" | "player";
  mode?: GameMode;
  nickname?: string;
  avatar?: string;
  /** Token guardado no navegador para voltar ao mesmo lugar depois de recarregar. */
  reconnectToken?: string;
}

/** Navegador -> servidor. */
export interface ClientMessages {
  ping: Record<string, never>;
  /** lobby: marca/desmarca "Pronto". A partida começa quando todos estiverem prontos. */
  ready: { ready: boolean };
  /** genreVote: voto num gênero. */
  vote: { genreId: string };
  /** writing: entrega o slide da rodada. */
  submit: { title: string; caption: string; emoji: string };
  /** presenting, só o assistente: passa para o próximo slide. */
  next: Record<string, never>;
  /** presenting, plateia: voto para pular o slide (maioria simples). */
  skip: Record<string, never>;
  /** ended: volta ao lobby com os mesmos jogadores. */
  restart: Record<string, never>;
  /** presenting/intro: mensagem no chat da live. */
  chat: { text: string };
  /** rating: avaliação da apresentação (estrelas, slide favorito e se a virada colou). Pode ser reenviada até o fim. */
  rate: { stars: number; bestSlide: number | null; pivotOk: boolean | null };
  /** presenting: reação rápida (um dos emojis de CHAT.reactions). */
  react: { emoji: string };
  /** presenting: ferramenta de caos. `emoji` só vale para a chuva. */
  chaos: { kind: ChaosKind; emoji?: string };
}

export type ClientMessageType = keyof ClientMessages;

/** Servidor -> navegador. */
export interface ServerMessages {
  state: { state: PublicRoomState; serverNow: number };
  welcome: { role: "tv" | "player"; playerId?: string; reconnectToken: string };
  error: { code: ErrorCode; message: string };
  /** Tarefa de criação do jogador (ou null quando não há nada a fazer). */
  task: WritingTask | null;
}
