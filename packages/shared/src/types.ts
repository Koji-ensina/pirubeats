/**
 * Contrato de dados do Cronobeat. Fonte única de verdade para engine, servidor,
 * site e importador. Mudanças aqui precisam ser combinadas no ORCHESTRATION.md.
 */

/** Uma música do catálogo ou de uma playlist importada. Nunca vai inteira para o navegador de um jogador. */
export interface Song {
  /** Identificador estável, ex.: "djavan-oceano". */
  id: string;
  artist: string;
  title: string;
  /** Ano do lançamento ORIGINAL da gravação (não de coletânea/remaster). */
  year: number;
  /** Pacote a que pertence, ex.: "mpb", "sertanejo", "pop-80s". Playlists importadas usam "custom". */
  pack: string;
  /** Gênero musical (slug de GENRES, ex.: "rock"). Opcional: playlists importadas não têm. */
  genre?: string;
  /** Vídeo do YouTube que toca no celular do DJ nas rodadas dos outros. */
  youtubeId?: string;
  /** Vídeo alternativo (lyric video / áudio oficial) se o principal não puder ser embutido. */
  youtubeAltId?: string;
  /** Segundo em que o refrão começa no vídeo do YouTube. */
  startSeconds?: number;
  /** Faixa no Deezer; a URL da prévia é buscada na hora (as URLs expiram). */
  deezerId?: number;
  /** A faixa do Deezer tem prévia de 30 s. Só essas podem cair na vez do DJ ou no modo Todos Juntos. */
  hasPreview: boolean;
  /** Código ISRC da gravação, quando conhecido. */
  isrc?: string;
  /** De onde veio o ano. */
  yearSource?: "musicbrainz" | "deezer" | "manual";
  /** Motivo de dúvida sobre o ano (fontes discordam, regravação, ao vivo...). Vazio = confiável. */
  yearFlag?: string;
}

/** Carta já revelada, que fica na linha do tempo de alguém. */
export interface RevealedCard {
  songId: string;
  artist: string;
  title: string;
  year: number;
}

/** Linha do tempo de um jogador: cartas em ordem crescente de ano. */
export type Timeline = RevealedCard[];

/**
 * Modos do MVP.
 * - classic: um jogador por vez posiciona a carta; os outros podem desafiar.
 * - together: todos posicionam a mesma música ao mesmo tempo (sempre Deezer).
 * - beforeAfter: aparece um ano de referência; cada um responde antes ou depois.
 */
export type GameMode = "classic" | "together" | "beforeAfter";

export type AudioSource = "youtube" | "deezer";

export interface RoomConfig {
  mode: GameMode;
  /** "basic" (catálogo inteiro), um pacote ("mpb") ou o id de uma playlist importada. */
  deckId: string;
  /** Cartas para vencer. Padrão 10. */
  targetCards: number;
  /** Segundos para posicionar a carta. Padrão 30. */
  turnSeconds: number;
  /** Segundos de janela para desafiar depois que o jogador da vez confirma. Padrão 8. */
  challengeSeconds: number;
  /** Fichas iniciais. Padrão 2. */
  startingTokens: number;
}

/**
 * Fases da partida.
 * lobby -> (start) -> turn -> challenge -> reveal -> turn ... -> ended
 * No modo together/beforeAfter a fase "challenge" é pulada.
 */
export type Phase = "lobby" | "turn" | "challenge" | "reveal" | "ended";

export interface PublicPlayer {
  id: string;
  nickname: string;
  avatar: string;
  isDj: boolean;
  connected: boolean;
  tokens: number;
  timeline: Timeline;
}

/** Desafio feito na rodada (público durante a fase challenge; a posição só aparece na revelação). */
export interface PublicChallenge {
  playerId: string;
  /** Só preenchido na revelação. */
  slot?: number;
}

/**
 * Estado público da sala, idêntico para todos os navegadores.
 * REGRA DE OURO: nada aqui revela artista, título ou ano da carta em jogo antes da fase "reveal".
 */
export interface PublicRoomState {
  code: string;
  phase: Phase;
  config: RoomConfig;
  players: PublicPlayer[];
  /** Ordem dos turnos (ids). */
  turnOrder: string[];
  /** Jogador da vez (modo classic). */
  activePlayerId?: string;
  /** Número da rodada, a partir de 1. */
  round: number;
  /** Timestamp (ms, relógio do servidor) em que a fase atual termina. */
  phaseEndsAt?: number;
  /** De onde vem o som desta rodada (o DJ precisa saber; os outros só exibem). */
  audioSource?: AudioSource;
  /** Modo beforeAfter: ano de referência da rodada. */
  referenceYear?: number;
  /** Posição escolhida pelo jogador da vez, visível na fase challenge. */
  pendingSlot?: number;
  challenges: PublicChallenge[];
  /** Modos together/beforeAfter: ids de quem já respondeu na rodada (sem revelar a resposta). */
  answered?: string[];
  /** Cronômetro parado porque o DJ caiu (o som sai do celular dele). */
  paused?: boolean;
  /** Preenchido só na fase reveal. */
  reveal?: RevealInfo;
  winnerId?: string;
  /** Por que a partida acabou (fase ended). */
  endReason?: "target" | "deckExhausted";
}

export interface RoundResult {
  playerId: string;
  /** Acertou a posição/resposta. */
  correct: boolean;
  /** Ficou com a carta (pode ser um desafiante que roubou). */
  wonCard: boolean;
  /** Ganhou ficha por acertar artista E título. */
  earnedToken: boolean;
  /** Fichas gastas na rodada (desafio, pular). */
  spentTokens: number;
}

export interface RevealInfo {
  card: RevealedCard;
  results: RoundResult[];
}

export const DEFAULT_CONFIG: RoomConfig = {
  mode: "classic",
  deckId: "basic",
  targetCards: 10,
  turnSeconds: 30,
  challengeSeconds: 8,
  startingTokens: 2,
};

export const RULES = {
  maxTokens: 5,
  skipCost: 1,
  challengeCost: 1,
  buyCost: 3,
  /** Segundos que a revelação fica na tela antes da próxima rodada (o DJ pode avançar antes). */
  revealSeconds: 8,
  minPlayers: 2,
  maxPlayers: 12,
  /** Mínimo de músicas para um baralho por gênero/década poder ser escolhido na partida. */
  minGenreSongs: 15,
} as const;
