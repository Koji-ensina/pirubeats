/**
 * Busca a URL fresca da prévia de 30 s do Deezer (as URLs expiram em poucas horas).
 */
export interface PreviewResolver {
  /** URL da prévia, ou undefined se a faixa não tiver prévia (ou o Deezer falhar). */
  resolve(deezerId: number): Promise<string | undefined>;
}

export interface DeezerPreviewResolverOptions {
  /** Base da API. Padrão https://api.deezer.com */
  baseUrl?: string;
  /** Validade do cache (ms). Padrão 10 min: bem abaixo da expiração das URLs. */
  cacheMs?: number;
  /** Tempo máximo de cada requisição (ms). Padrão 4 s. */
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
  now?: () => number;
}

export class DeezerPreviewResolver implements PreviewResolver {
  private cache = new Map<number, { url: string | undefined; at: number }>();
  private baseUrl: string;
  private cacheMs: number;
  private timeoutMs: number;
  private fetchImpl: typeof fetch;
  private now: () => number;

  constructor(options: DeezerPreviewResolverOptions = {}) {
    this.baseUrl = options.baseUrl ?? "https://api.deezer.com";
    this.cacheMs = options.cacheMs ?? 10 * 60_000;
    this.timeoutMs = options.timeoutMs ?? 4_000;
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.now = options.now ?? Date.now;
  }

  async resolve(deezerId: number): Promise<string | undefined> {
    const hit = this.cache.get(deezerId);
    if (hit && this.now() - hit.at < this.cacheMs) return hit.url;
    let url: string | undefined;
    try {
      const res = await this.fetchImpl(`${this.baseUrl}/track/${encodeURIComponent(String(deezerId))}`, {
        signal: AbortSignal.timeout(this.timeoutMs),
      });
      if (!res.ok) return undefined; // erro transitório: não guarda no cache
      const body = (await res.json()) as { preview?: unknown; error?: unknown; readable?: unknown };
      if (body.error) {
        url = undefined;
      } else {
        url = typeof body.preview === "string" && body.preview.startsWith("http") ? body.preview : undefined;
      }
    } catch {
      return undefined;
    }
    this.cache.set(deezerId, { url, at: this.now() });
    if (this.cache.size > 2000) {
      const oldest = this.cache.keys().next().value;
      if (oldest !== undefined) this.cache.delete(oldest);
    }
    return url;
  }
}

/** Para testes: resolve tudo para uma URL fixa (ou recusa os ids da lista). */
export class StaticPreviewResolver implements PreviewResolver {
  constructor(private missing: Set<number> = new Set()) {}
  async resolve(deezerId: number): Promise<string | undefined> {
    return this.missing.has(deezerId) ? undefined : `https://cdn.test/preview/${deezerId}.mp3`;
  }
}
