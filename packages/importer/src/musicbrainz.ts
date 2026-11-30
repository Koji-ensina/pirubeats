import { RateLimiter, getJson, sleep } from "./http.js";
import { similarity } from "@cronobeat/text";
import type { FetchLike } from "./types.js";
import { MB_USER_AGENT } from "./types.js";

const BASE = "https://musicbrainz.org/ws/2";

interface MbRecording {
  title?: string;
  score?: number;
  "first-release-date"?: string;
  "artist-credit"?: { name?: string; artist?: { name?: string } }[];
  releases?: { date?: string }[];
}

export interface MbResult {
  /** A consulta funcionou (mesmo sem achar nada). */
  reachable: boolean;
  /** O MusicBrainz tinha a gravação. */
  found: boolean;
  year?: number;
}

const yearOf = (d?: string): number | undefined => {
  const m = d?.match(/^(\d{4})/);
  return m ? Number(m[1]) : undefined;
};

function minYear(rows: MbRecording[]): number | undefined {
  let best: number | undefined;
  for (const r of rows) {
    const ys = [yearOf(r["first-release-date"]), ...(r.releases ?? []).map((x) => yearOf(x.date))];
    for (const y of ys) if (y && y >= 1900 && (best === undefined || y < best)) best = y;
  }
  return best;
}

/** Cliente do MusicBrainz: 1 requisição/s, User-Agent identificado, respeita 503. */
export class MusicBrainzClient {
  private readonly limiter: RateLimiter;
  private failures = 0;
  constructor(
    private readonly fetchFn: FetchLike = fetch,
    opts: { minIntervalMs?: number; wait?: (ms: number) => Promise<void>; maxConsecutiveFailures?: number; timeoutMs?: number } = {},
  ) {
    this.limiter = new RateLimiter(opts.minIntervalMs ?? 1100, Date.now, opts.wait ?? sleep);
    this.maxFailures = opts.maxConsecutiveFailures ?? 3;
    this.wait = opts.wait ?? sleep;
    this.timeoutMs = opts.timeoutMs ?? 12000;
  }
  private readonly maxFailures: number;
  private readonly wait: (ms: number) => Promise<void>;
  private readonly timeoutMs: number;

  /** Depois de várias falhas seguidas (rede fora, bloqueio), para de tentar na rodada. */
  get disabled(): boolean {
    return this.failures >= this.maxFailures;
  }

  private async get<T>(path: string): Promise<T | null | undefined> {
    if (this.disabled) return undefined;
    try {
      const data = await getJson<T>(`${BASE}${path}`, {
        fetch: this.fetchFn,
        limiter: this.limiter,
        headers: { "User-Agent": MB_USER_AGENT },
        retries: 2,
        wait: this.wait,
        timeoutMs: this.timeoutMs,
      });
      this.failures = 0;
      return data;
    } catch {
      this.failures++;
      return undefined;
    }
  }

  async yearByIsrc(isrc: string): Promise<MbResult> {
    const data = await this.get<{ recordings?: MbRecording[] }>(`/isrc/${encodeURIComponent(isrc)}?inc=releases&fmt=json`);
    if (data === undefined) return { reachable: false, found: false };
    const rows = data?.recordings ?? [];
    return { reachable: true, found: rows.length > 0, year: minYear(rows) };
  }

  /** Plano B sem ISRC: busca de gravação por artista + título, aceitando só correspondências fortes. */
  async yearByArtistTitle(artist: string, title: string): Promise<MbResult> {
    const q = `recording:"${title.replace(/"/g, " ")}" AND artist:"${artist.replace(/"/g, " ")}"`;
    const data = await this.get<{ recordings?: MbRecording[] }>(`/recording?query=${encodeURIComponent(q)}&limit=10&fmt=json`);
    if (data === undefined) return { reachable: false, found: false };
    const good = (data?.recordings ?? []).filter((r) => {
      const credit = (r["artist-credit"] ?? []).map((c) => c.name ?? c.artist?.name ?? "").join(" ");
      return (r.score ?? 0) >= 90 && similarity(r.title ?? "", title) >= 0.85 && similarity(credit, artist) >= 0.8;
    });
    return { reachable: true, found: good.length > 0, year: minYear(good) };
  }
}
