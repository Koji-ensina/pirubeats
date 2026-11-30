import { cleanYouTubeTitle } from "@cronobeat/text";
import type { FetchLike, TrackQuery } from "./types.js";
import { MAX_TRACKS } from "./types.js";

export interface YouTubeItem {
  title: string;
  channel?: string;
}

/** Lê os itens de uma playlist do YouTube / YouTube Music. */
export interface YouTubePlaylistReader {
  read(playlistId: string): Promise<YouTubeItem[]>;
}

/** Usa a YouTube Data API v3 (precisa de chave; `www.googleapis.com` pode estar bloqueado em alguns ambientes). */
export class DataApiYouTubeReader implements YouTubePlaylistReader {
  constructor(
    private readonly apiKey: string,
    private readonly fetchFn: FetchLike = fetch,
  ) {}
  async read(playlistId: string): Promise<YouTubeItem[]> {
    const out: YouTubeItem[] = [];
    let pageToken = "";
    while (out.length < MAX_TRACKS) {
      const url =
        `https://www.googleapis.com/youtube/v3/playlistItems?part=snippet&maxResults=50&playlistId=${encodeURIComponent(playlistId)}` +
        `&key=${this.apiKey}${pageToken ? `&pageToken=${pageToken}` : ""}`;
      const res = await this.fetchFn(url);
      if (!res.ok) throw new Error(`YouTube Data API respondeu ${res.status}.`);
      const json = (await res.json()) as {
        nextPageToken?: string;
        items?: { snippet?: { title?: string; videoOwnerChannelTitle?: string } }[];
      };
      for (const it of json.items ?? []) {
        const t = it.snippet?.title;
        if (t && !/^(deleted|private) video$/i.test(t)) out.push({ title: t, channel: it.snippet?.videoOwnerChannelTitle });
      }
      if (!json.nextPageToken) break;
      pageToken = json.nextPageToken;
    }
    return out.slice(0, MAX_TRACKS);
  }
}

function collect(node: unknown, out: YouTubeItem[]): void {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) {
    for (const n of node) collect(n, out);
    return;
  }
  const obj = node as Record<string, unknown>;
  const r = (obj.playlistVideoRenderer ?? obj.playlistPanelVideoRenderer) as Record<string, any> | undefined;
  if (r) {
    const title = r.title?.runs?.[0]?.text ?? r.title?.simpleText;
    const channel = r.shortBylineText?.runs?.[0]?.text ?? r.longBylineText?.runs?.[0]?.text;
    if (typeof title === "string") out.push({ title, channel });
    return;
  }
  for (const v of Object.values(obj)) collect(v, out);
}

/** Extrai itens do `ytInitialData` de uma página pública de playlist (sem a continuação: cerca de 100 itens). */
export function parseYouTubePlaylistHtml(html: string): YouTubeItem[] {
  const m = html.match(/var ytInitialData\s*=\s*(\{.*?\});\s*<\/script>/s);
  if (!m) return [];
  try {
    const items: YouTubeItem[] = [];
    collect(JSON.parse(m[1]!), items);
    return items;
  } catch {
    return [];
  }
}

/** Raspa a página pública da playlist. Frágil por natureza e limitado à primeira leva (~100). */
export class ScrapeYouTubeReader implements YouTubePlaylistReader {
  constructor(private readonly fetchFn: FetchLike = fetch) {}
  async read(playlistId: string): Promise<YouTubeItem[]> {
    const res = await this.fetchFn(`https://www.youtube.com/playlist?list=${encodeURIComponent(playlistId)}`, {
      headers: { "Accept-Language": "en-US,en;q=0.9", "User-Agent": "Mozilla/5.0 (compatible; Cronobeat)" },
    });
    if (!res.ok) throw new Error(`YouTube respondeu ${res.status} ao abrir a playlist.`);
    const items = parseYouTubePlaylistHtml(await res.text());
    if (!items.length) {
      throw new Error(
        "Não consegui ler essa playlist do YouTube (privada, vazia ou página mudou). " +
          "Defina YOUTUBE_API_KEY para usar a YouTube Data API ou cole as músicas como texto.",
      );
    }
    return items.slice(0, MAX_TRACKS);
  }
}

/** Data API quando houver `YOUTUBE_API_KEY`; senão, raspagem da página pública. */
export function createYouTubeReader(fetchFn: FetchLike = fetch, env: Record<string, string | undefined> = process.env): YouTubePlaylistReader {
  const key = env.YOUTUBE_API_KEY;
  return key ? new DataApiYouTubeReader(key, fetchFn) : new ScrapeYouTubeReader(fetchFn);
}

export function youtubeItemsToQueries(items: YouTubeItem[]): TrackQuery[] {
  return items.map((it) => {
    const c = cleanYouTubeTitle(it.title, it.channel);
    // Sem separar artista e título: manda o título cru e deixa a busca do Deezer decidir.
    if (!c) return { raw: it.title, artist: "", title: it.title, ambiguous: false };
    return { raw: it.title, artist: c.artist, title: c.title, ambiguous: true };
  });
}
