import type { Song } from "@cronobeat/shared";

export type { Song };

/** Uma linha de entrada ainda não casada com o Deezer. */
export interface TrackQuery {
  /** Texto original (para `unmatched`). */
  raw: string;
  artist: string;
  title: string;
  /** Verdadeiro quando "A - B" pode estar invertido (decide-se pelo Deezer). */
  ambiguous?: boolean;
  /** Faixa do Deezer já conhecida (leitura de playlist do Deezer). */
  deezer?: DeezerTrack;
}

export type ParsedInput =
  | { kind: "deezer"; playlistId: string }
  | { kind: "youtube"; playlistId: string }
  | { kind: "text"; queries: TrackQuery[] };

export interface DeezerTrack {
  id: number;
  title: string;
  title_short?: string;
  title_version?: string;
  isrc?: string;
  preview?: string;
  rank?: number;
  duration?: number;
  release_date?: string;
  artist: { id?: number; name: string };
  album?: { id?: number; title: string; release_date?: string };
}

export interface ImportProgress {
  done: number;
  total: number;
  current?: string;
}

export interface ImportResult {
  songs: Song[];
  /** Linhas que não casaram com nenhuma faixa do Deezer. */
  unmatched: string[];
}

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export const MAX_TRACKS = 200;
export const MB_USER_AGENT = "Cronobeat/0.1 ( cronobeat-dev )";
