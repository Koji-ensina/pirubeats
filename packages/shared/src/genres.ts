import type { Song } from "./types";
import { RULES } from "./types";

/** Gêneros do catálogo: slug (campo `genre` da música) → nome na interface. */
export const GENRES: Record<string, string> = {
  pop: "Pop",
  rock: "Rock",
  mpb: "MPB",
  "hip-hop": "Hip-hop",
  funk: "Funk",
  sertanejo: "Sertanejo",
  "samba-pagode": "Samba e pagode",
  "axe-forro": "Axé, forró e brega",
  "soul-rnb": "Soul e R&B",
  reggae: "Reggae",
  eletronica: "Eletrônica",
};

export const GENRE_PREFIX = "genre:";
export const DECADE_PREFIX = "decade:";

export function genreDeckId(genre: string): string {
  return `${GENRE_PREFIX}${genre}`;
}

export function decadeDeckId(decade: number): string {
  return `${DECADE_PREFIX}${decade}`;
}

export function decadeOf(year: number): number {
  return Math.floor(year / 10) * 10;
}

export function decadeName(decade: number): string {
  return decade < 2000 ? `Anos ${String(decade).slice(2)}` : `Anos ${decade}`;
}

/** true se o baralho tem músicas suficientes para uma partida. */
export function hasEnoughSongs(count: number): boolean {
  return count >= RULES.minGenreSongs;
}

/** Resolve "genre:rock" / "decade:1980" em nome e músicas; undefined se o id não for desse tipo. */
export function resolveGenreDeck(id: string, songs: Song[]): { name: string; songs: Song[] } | undefined {
  if (id.startsWith(GENRE_PREFIX)) {
    const genre = id.slice(GENRE_PREFIX.length);
    const name = GENRES[genre];
    if (!name) return undefined;
    return { name, songs: songs.filter((s) => s.genre === genre) };
  }
  if (id.startsWith(DECADE_PREFIX)) {
    const decade = Number(id.slice(DECADE_PREFIX.length));
    if (!Number.isInteger(decade) || decade % 10 !== 0) return undefined;
    return { name: decadeName(decade), songs: songs.filter((s) => decadeOf(s.year) === decade) };
  }
  return undefined;
}
