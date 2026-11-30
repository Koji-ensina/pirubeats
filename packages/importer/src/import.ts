import type { Song } from "@cronobeat/shared";
import { DeezerClient } from "./deezer.js";
import { pickBest } from "./match.js";
import { MusicBrainzClient } from "./musicbrainz.js";
import { YearOverrides } from "./overrides.js";
import { parsePlaylistInput } from "./parse.js";
import { slugify } from "./textShim.js";
import type { DeezerTrack, FetchLike, ImportProgress, ImportResult, TrackQuery } from "./types.js";
import { MAX_TRACKS } from "./types.js";
import { decideYear, deezerYear } from "./year.js";
import { type YouTubePlaylistReader, createYouTubeReader, youtubeItemsToQueries } from "./youtube.js";

export interface ImportOptions {
  onProgress?: (p: ImportProgress) => void;
  /** Pacote das músicas (padrão "custom"). */
  pack?: string;
  fetch?: FetchLike;
  overrides?: YearOverrides;
  youtube?: YouTubePlaylistReader;
  deezer?: DeezerClient;
  musicbrainz?: MusicBrainzClient;
  maxTracks?: number;
}

/** Acha a faixa do Deezer para uma consulta (tentando as duas ordens quando "A - B" é ambíguo). */
export async function matchQuery(q: TrackQuery, deezer: DeezerClient): Promise<{ track: DeezerTrack; swapped: boolean } | null> {
  if (q.deezer) return { track: q.deezer, swapped: false };
  const tryOrder = async (artist: string, title: string) => {
    const best = pickBest({ artist, title }, await deezer.searchArtistTitle(artist, title));
    return best;
  };
  const first = await tryOrder(q.artist, q.title);
  if (!q.ambiguous || !q.artist) return first ? { track: first.track, swapped: false } : null;
  if (first && first.score >= 0.9) return { track: first.track, swapped: false };
  const second = await tryOrder(q.title, q.artist);
  if (!first && !second) return null;
  if (second && (!first || second.score > first.score)) return { track: second.track, swapped: true };
  return first ? { track: first.track, swapped: false } : null;
}

export async function buildSong(
  track: DeezerTrack,
  deezer: DeezerClient,
  mb: MusicBrainzClient,
  pack: string,
): Promise<Song | null> {
  const full = track.release_date ? track : ((await deezer.track(track.id)) ?? track);
  const isrc = full.isrc ?? track.isrc;
  const artist = full.artist.name;
  const title = (full.title_short ?? full.title).trim();
  const mbRes = isrc ? await mb.yearByIsrc(isrc) : await mb.yearByArtistTitle(artist, title);
  const decision = decideYear({
    deezerYear: deezerYear(full),
    mbYear: mbRes.year,
    mbReachable: mbRes.reachable,
    mbFound: mbRes.found,
    hasIsrc: Boolean(isrc),
    trackText: `${full.title} ${full.title_version ?? ""} ${full.album?.title ?? ""}`,
    albumTitle: full.album?.title,
  });
  if (decision.year === undefined) return null;
  return {
    id: slugify(`${artist} ${title}`),
    artist,
    title,
    year: decision.year,
    pack,
    deezerId: full.id,
    hasPreview: Boolean(full.preview),
    ...(isrc ? { isrc } : {}),
    yearSource: decision.yearSource,
    ...(decision.yearFlag ? { yearFlag: decision.yearFlag } : {}),
  };
}

/** Lê a playlist/texto, casa com o Deezer, descobre o ano e aplica as correções salvas. */
export async function importPlaylist(input: string, opts: ImportOptions = {}): Promise<ImportResult> {
  const fetchFn = opts.fetch ?? fetch;
  const deezer = opts.deezer ?? new DeezerClient(fetchFn);
  const mb = opts.musicbrainz ?? new MusicBrainzClient(fetchFn);
  const overrides = opts.overrides ?? YearOverrides.load();
  const pack = opts.pack ?? "custom";
  const max = Math.min(opts.maxTracks ?? MAX_TRACKS, MAX_TRACKS);

  const parsed = await parsePlaylistInput(input, { fetch: fetchFn });
  let queries: TrackQuery[];
  if (parsed.kind === "text") queries = parsed.queries;
  else if (parsed.kind === "deezer") {
    const tracks = await deezer.playlistTracks(parsed.playlistId, max);
    queries = tracks.map((t) => ({ raw: `${t.artist.name} - ${t.title}`, artist: t.artist.name, title: t.title, deezer: t }));
  } else {
    const reader = opts.youtube ?? createYouTubeReader(fetchFn);
    queries = youtubeItemsToQueries(await reader.read(parsed.playlistId));
  }
  queries = queries.slice(0, max);

  const songs: Song[] = [];
  const unmatched: string[] = [];
  const usedIds = new Set<string>();
  const usedDeezer = new Set<number>();
  let done = 0;
  for (const q of queries) {
    opts.onProgress?.({ done, total: queries.length, current: q.raw });
    try {
      const m = await matchQuery(q, deezer);
      if (!m) unmatched.push(q.raw);
      else if (usedDeezer.has(m.track.id)) {
        /* repetida na lista: ignora */
      } else {
        const song = await buildSong(m.track, deezer, mb, pack);
        if (!song) unmatched.push(`${q.raw} (sem ano)`);
        else {
          usedDeezer.add(m.track.id);
          let id = song.id;
          for (let n = 2; usedIds.has(id); n++) id = `${song.id}-${n}`;
          usedIds.add(id);
          songs.push(overrides.apply({ ...song, id }));
        }
      }
    } catch (e) {
      unmatched.push(`${q.raw} (erro: ${e instanceof Error ? e.message : String(e)})`);
    }
    done++;
  }
  opts.onProgress?.({ done, total: queries.length });
  return { songs, unmatched };
}
