import { normalize, similarity } from "@cronobeat/text";
import type { DeezerTrack, TrackQuery } from "./types.js";

const VERSION_PENALTY =
  /\b(live|ao vivo|en vivo|karaoke|karaok[eê]|cover|tribute|tributo|remix|instrumental|acoustic|ac[uú]stic[oa]|unplugged|playback|sped up|slowed|8d|nightcore|made famous|originally performed|in the style of)\b/i;
const SOFT_PENALTY = /\b(remaster(?:ed)?|remasterizad[oa]|mono|stereo version|radio edit|version|vers[aã]o|demo|edit)\b/i;

/** Tira "(Ao Vivo)", "- Remastered 2011", "[feat. X]" para comparar o título "núcleo". */
export function coreTitle(title: string): string {
  return title
    .replace(/\s*[\(\[][^\)\]]*[\)\]]/g, " ")
    .replace(/\s+[-–—]\s+(remaster\w*|\d{4}\s+remaster\w*|live|ao vivo|mono|stereo|radio edit|single version|version).*$/i, "")
    .replace(/\s+/g, " ")
    .trim();
}

function artistScore(queryArtist: string, trackArtist: string): number {
  if (!normalize(queryArtist)) return 1;
  let best = similarity(queryArtist, trackArtist);
  const nq = ` ${normalize(queryArtist)} `;
  const nt = ` ${normalize(trackArtist)} `;
  if (nt.length > 4 && (nq.includes(nt) || nt.includes(nq))) best = Math.max(best, 0.92);
  // "Artista feat. X" / "A & B": compara com o primeiro nome.
  const first = queryArtist.split(/\s+(?:feat\.?|ft\.?|com|part\.?|&|e|x|,)\s+|,/i)[0] ?? queryArtist;
  best = Math.max(best, similarity(first, trackArtist) * 0.95);
  return best;
}

export interface Scored {
  track: DeezerTrack;
  score: number;
  artistSim: number;
  titleSim: number;
  penalty: number;
}

export function scoreCandidate(q: Pick<TrackQuery, "artist" | "title">, t: DeezerTrack): Scored {
  const artistSim = artistScore(q.artist, t.artist.name);
  const titleSim = Math.max(similarity(coreTitle(q.title), coreTitle(t.title)), similarity(q.title, t.title_short ?? t.title));
  const wantsVersion = VERSION_PENALTY.exec(`${q.title}`)?.[1]?.toLowerCase();
  let penalty = 0;
  const inTitle = VERSION_PENALTY.exec(`${t.title} ${t.title_version ?? ""}`)?.[1]?.toLowerCase();
  const inAlbum = VERSION_PENALTY.exec(t.album?.title ?? "")?.[1]?.toLowerCase();
  if (inTitle && inTitle !== wantsVersion) penalty += 0.3;
  // Álbum ao vivo / tributo pesa menos: o título sozinho às vezes vem limpo mesmo numa gravação ao vivo.
  else if (inAlbum && inAlbum !== wantsVersion) penalty += 0.12;
  if (!wantsVersion && SOFT_PENALTY.test(`${t.title} ${t.title_version ?? ""}`)) penalty += 0.04;
  // Desempate por popularidade: a versão original costuma ser a mais tocada.
  const popularity = Math.min(1, (t.rank ?? 0) / 1_000_000) * 0.05;
  const score = 0.45 * artistSim + 0.55 * titleSim - penalty + popularity;
  return { track: t, score, artistSim, titleSim, penalty };
}

export const MIN_ARTIST = 0.6;
export const MIN_TITLE = 0.6;

/** Escolhe o melhor candidato (ou null se nenhum parecer a música pedida). */
export function pickBest(q: Pick<TrackQuery, "artist" | "title">, candidates: DeezerTrack[]): Scored | null {
  let best: Scored | null = null;
  for (const c of candidates) {
    const s = scoreCandidate(q, c);
    if (s.artistSim < MIN_ARTIST || s.titleSim < MIN_TITLE) continue;
    if (!best || s.score > best.score) best = s;
  }
  return best;
}
