import type { FetchLike } from "./types.js";

export const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Fila com intervalo mínimo entre requisições (ex.: MusicBrainz = 1/s). */
export class RateLimiter {
  private last = 0;
  private chain: Promise<unknown> = Promise.resolve();
  constructor(
    private readonly minIntervalMs: number,
    private readonly now: () => number = Date.now,
    private readonly wait: (ms: number) => Promise<void> = sleep,
  ) {}

  schedule<T>(fn: () => Promise<T>): Promise<T> {
    const run = async () => {
      const delta = this.now() - this.last;
      if (delta < this.minIntervalMs) await this.wait(this.minIntervalMs - delta);
      this.last = this.now();
      return fn();
    };
    const p = this.chain.then(run, run);
    this.chain = p.catch(() => undefined);
    return p;
  }

  /** Empurra a próxima requisição para pelo menos `ms` à frente (ex.: depois de um 503). */
  backoff(ms: number) {
    this.last = Math.max(this.last, this.now() + ms - this.minIntervalMs);
  }
}

export interface GetJsonOptions {
  fetch: FetchLike;
  limiter?: RateLimiter;
  headers?: Record<string, string>;
  retries?: number;
  wait?: (ms: number) => Promise<void>;
  /** Timeout por tentativa. */
  timeoutMs?: number;
}

export class HttpError extends Error {
  constructor(
    public readonly status: number,
    public readonly url: string,
  ) {
    super(`HTTP ${status} em ${url}`);
  }
}

/** GET JSON com retry em 429/503/erro de rede e respeito a Retry-After. 404 vira `null`. */
export async function getJson<T>(url: string, opts: GetJsonOptions): Promise<T | null> {
  const retries = opts.retries ?? 3;
  const wait = opts.wait ?? sleep;
  let lastErr: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const doFetch = async () => {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? 15000);
      try {
        return await opts.fetch(url, { headers: { Accept: "application/json", ...opts.headers }, signal: ctrl.signal });
      } finally {
        clearTimeout(timer);
      }
    };
    try {
      const res = await (opts.limiter ? opts.limiter.schedule(doFetch) : doFetch());
      if (res.status === 404) return null;
      if (res.status === 429 || res.status === 503 || (res.status === 403 && attempt < retries)) {
        const ra = Number(res.headers.get("retry-after"));
        const delay = Number.isFinite(ra) && ra > 0 ? ra * 1000 : 2000 * 2 ** attempt;
        opts.limiter?.backoff(delay);
        lastErr = new HttpError(res.status, url);
        if (!opts.limiter) await wait(delay);
        continue;
      }
      if (!res.ok) throw new HttpError(res.status, url);
      return (await res.json()) as T;
    } catch (e) {
      if (e instanceof HttpError && e.status < 500) throw e;
      lastErr = e;
      if (attempt < retries) await wait(500 * 2 ** attempt);
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
}
