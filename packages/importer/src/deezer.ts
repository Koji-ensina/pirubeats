import { RateLimiter, getJson, sleep } from "./http.js";
import type { DeezerTrack, FetchLike } from "./types.js";
import { MAX_TRACKS } from "./types.js";

const BASE = "https://api.deezer.com";

interface DeezerList<T> {
  data?: T[];
  next?: string;
  total?: number;
  error?: { type?: string; message?: string; code?: number };
}

export class DeezerClient {
  private readonly limiter: RateLimiter;
  constructor(
    private readonly fetchFn: FetchLike = fetch,
    opts: { minIntervalMs?: number; wait?: (ms: number) => Promise<void> } = {},
  ) {
    this.limiter = new RateLimiter(opts.minIntervalMs ?? 110, Date.now, opts.wait ?? sleep);
    this.wait = opts.wait ?? sleep;
  }
  private readonly wait: (ms: number) => Promise<void>;

  private async get<T extends { error?: { code?: number; message?: string } }>(path: string): Promise<T | null> {
    for (let attempt = 0; attempt < 4; attempt++) {
      const data = await getJson<T>(`${BASE}${path}`, { fetch: this.fetchFn, limiter: this.limiter, wait: this.wait });
      // A API do Deezer devolve erros com HTTP 200; código 4 = limite de requisições.
      if (data?.error?.code === 4) {
        await this.wait(1500 * (attempt + 1));
        continue;
      }
      return data;
    }
    throw new Error("Deezer: limite de requisições excedido.");
  }

  /** Faixas de uma playlist (paginado, até 200). */
  async playlistTracks(playlistId: string, max = MAX_TRACKS): Promise<DeezerTrack[]> {
    const out: DeezerTrack[] = [];
    let index = 0;
    while (out.length < max) {
      const page = await this.get<DeezerList<DeezerTrack>>(`/playlist/${playlistId}/tracks?limit=100&index=${index}`);
      if (!page || page.error) {
        throw new Error(`Não consegui ler a playlist do Deezer (${page?.error?.message ?? "não encontrada ou privada"}).`);
      }
      const rows = page.data ?? [];
      out.push(...rows.filter((t) => t.id > 0));
      if (!page.next || rows.length === 0) break;
      index += rows.length;
    }
    return out.slice(0, max);
  }

  async search(q: string, limit = 15): Promise<DeezerTrack[]> {
    const res = await this.get<DeezerList<DeezerTrack>>(`/search?q=${encodeURIComponent(q)}&limit=${limit}`);
    return res?.data ?? [];
  }

  /** Busca por campo e, se vier vazia (acontece com frequência), busca simples. */
  async searchArtistTitle(artist: string, title: string): Promise<DeezerTrack[]> {
    const clean = (s: string) => s.replace(/"/g, " ").trim();
    const a = clean(artist);
    const t = clean(title);
    const out: DeezerTrack[] = [];
    if (a && t) out.push(...(await this.search(`artist:"${a}" track:"${t}"`)));
    if (out.length < 3) {
      const seen = new Set(out.map((x) => x.id));
      for (const x of await this.search(`${a} ${t}`.trim())) if (!seen.has(x.id)) out.push(x);
    }
    return out;
  }

  /** Faixa completa (a busca não traz `release_date`). */
  async track(id: number): Promise<DeezerTrack | null> {
    const t = await this.get<DeezerTrack & { error?: { code?: number } }>(`/track/${id}`);
    return t && !t.error ? t : null;
  }
}
