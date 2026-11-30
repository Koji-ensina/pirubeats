/**
 * Importações de playlist em andamento ("use sua playlist").
 *
 * POST /import inicia um job em memória; GET /import/:id mostra o progresso e, no fim, as músicas
 * para o anfitrião revisar os anos; PUT /decks/:id com pares { songId, year } salva o baralho
 * e grava cada ano corrigido em year-overrides.json (a próxima playlist com a mesma música já vem certa).
 */
import { randomBytes } from "node:crypto";
import type { Song } from "@cronobeat/shared";
import { importPlaylist, YearOverrides, type ImportOptions, type ImportResult } from "@cronobeat/importer";

export type ImportFn = (input: string, opts: ImportOptions) => Promise<ImportResult>;

export interface ImportJob {
  id: string;
  status: "running" | "done" | "error";
  total: number;
  done: number;
  songs: Song[];
  unmatched: string[];
  error?: string;
  startedAt: number;
}

/** Formato que o site lê (apps/web/src/lib/importApi.ts). */
export interface ImportJobView {
  id: string;
  status: ImportJob["status"];
  progress: number;
  total: number;
  done: number;
  songs: { id: string; artist: string; title: string; year: number; yearFlag?: string }[];
  unmatched: string[];
  error?: string;
  deckId: string;
}

export class ImportLimitError extends Error {}

export interface ImportJobsOptions {
  run?: ImportFn;
  overridesPath: string;
  /** Importações simultâneas. Padrão 2 (o MusicBrainz aceita 1 consulta/s). */
  maxRunning?: number;
  /** Quanto tempo um job fica guardado. Padrão 6 h. */
  ttlMs?: number;
  now?: () => number;
  log?: (...args: unknown[]) => void;
}

export const MAX_SOURCE_CHARS = 20_000;

export class ImportJobs {
  private jobs = new Map<string, ImportJob>();
  private readonly run: ImportFn;
  private readonly now: () => number;

  constructor(private readonly opts: ImportJobsOptions) {
    this.run = opts.run ?? importPlaylist;
    this.now = opts.now ?? Date.now;
  }

  start(source: string): ImportJob {
    this.prune();
    const running = [...this.jobs.values()].filter((j) => j.status === "running").length;
    if (running >= (this.opts.maxRunning ?? 2)) throw new ImportLimitError("Já tem importação rodando. Espere ela terminar.");

    const id = `pl-${randomBytes(4).toString("hex")}`;
    const job: ImportJob = { id, status: "running", total: 0, done: 0, songs: [], unmatched: [], startedAt: this.now() };
    this.jobs.set(id, job);

    const overrides = YearOverrides.load(this.opts.overridesPath);
    this.run(source, {
      overrides,
      onProgress: (p) => {
        job.total = p.total;
        job.done = p.done;
      },
    })
      .then((r) => {
        job.songs = r.songs;
        job.unmatched = r.unmatched;
        job.done = job.total;
        job.status = r.songs.length > 0 ? "done" : "error";
        if (r.songs.length === 0) job.error = "Não achei nenhuma música dessa lista no Deezer.";
      })
      .catch((e: unknown) => {
        job.status = "error";
        job.error = e instanceof Error ? e.message : String(e);
        this.opts.log?.(`[import ${id}] erro:`, job.error);
      });
    return job;
  }

  get(id: string): ImportJob | undefined {
    return this.jobs.get(id);
  }

  view(job: ImportJob): ImportJobView {
    return {
      id: job.id,
      status: job.status,
      progress: job.status === "running" ? (job.total > 0 ? job.done / job.total : 0) : 1,
      total: job.total,
      done: job.done,
      songs: job.songs.map((s) => ({
        id: s.id,
        artist: s.artist,
        title: s.title,
        year: s.year,
        ...(s.yearFlag ? { yearFlag: s.yearFlag } : {}),
      })),
      unmatched: job.unmatched,
      ...(job.error ? { error: job.error } : {}),
      deckId: job.id,
    };
  }

  /**
   * Aplica a revisão do anfitrião: fica só com as músicas enviadas, com os anos escolhidos.
   * Anos alterados viram correções salvas. Devolve undefined se o job não existe ou não terminou.
   */
  applyReview(id: string, picks: { songId: string; year: number }[]): Song[] | undefined {
    const job = this.jobs.get(id);
    if (!job || job.status !== "done") return undefined;
    const byId = new Map(job.songs.map((s) => [s.id, s]));
    const overrides = YearOverrides.load(this.opts.overridesPath);
    let changed = false;
    const out: Song[] = [];
    for (const pick of picks) {
      const song = byId.get(pick.songId);
      if (!song) continue;
      const reviewed: Song = { ...song, year: pick.year };
      if (pick.year !== song.year) {
        overrides.set(song, pick.year, `Corrigido na revisão de playlist (antes ${song.year}).`);
        changed = true;
        reviewed.yearSource = "manual";
      }
      // Revisado pelo anfitrião: deixa de ser duvidoso.
      delete reviewed.yearFlag;
      out.push(reviewed);
    }
    if (changed) overrides.save();
    return out;
  }

  private prune() {
    const ttl = this.opts.ttlMs ?? 6 * 60 * 60 * 1000;
    const limit = this.now() - ttl;
    for (const [id, job] of this.jobs) if (job.status !== "running" && job.startedAt < limit) this.jobs.delete(id);
  }
}

/** Corpo do PUT /decks/:id vindo da tela de revisão: [{ songId, year }]. */
export function isReviewPicks(value: unknown): value is { songId: string; year: number }[] {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    value.every(
      (v) =>
        typeof v === "object" &&
        v !== null &&
        typeof (v as { songId?: unknown }).songId === "string" &&
        Number.isInteger((v as { year?: unknown }).year) &&
        (v as { year: number }).year >= 1900 &&
        (v as { year: number }).year <= 2100,
    )
  );
}
