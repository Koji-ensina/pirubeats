/**
 * Interface do importador de playlists (tela 9). O backend ainda não existe:
 * o orquestrador liga `HttpImportApi` ao servidor; enquanto isso a tela usa `MockImportApi`.
 *
 *   POST /import        { source: string }            -> { id }
 *   GET  /import/:id                                  -> ImportJob (com progresso)
 *   PUT  /decks/:id     { songs: [{ songId, year }] } -> {}
 */
import { isMockEnabled, serverHttpUrl } from "./connection";

export interface ImportedSong {
  id: string;
  artist: string;
  title: string;
  year: number;
  /** Motivo de dúvida sobre o ano (vazio = confiável). */
  yearFlag?: string;
}

export interface ImportJob {
  id: string;
  status: "running" | "done" | "error";
  /** 0..1 */
  progress: number;
  total: number;
  done: number;
  songs: ImportedSong[];
  /** Linhas da playlist que não foram achadas no Deezer. */
  unmatched?: string[];
  error?: string;
  deckId?: string;
}

export interface ImportApi {
  start(source: string): Promise<{ id: string }>;
  get(id: string): Promise<ImportJob>;
  save(id: string, songs: ImportedSong[]): Promise<{ deckId: string }>;
}

export class HttpImportApi implements ImportApi {
  private base = serverHttpUrl();
  async start(source: string) {
    const r = await fetch(`${this.base}/import`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ source }),
    });
    if (r.status === 429) throw new Error("busy");
    if (!r.ok) throw new Error("import_failed");
    return (await r.json()) as { id: string };
  }
  async get(id: string) {
    const r = await fetch(`${this.base}/import/${encodeURIComponent(id)}`);
    if (!r.ok) throw new Error("import_failed");
    return (await r.json()) as ImportJob;
  }
  async save(id: string, songs: ImportedSong[]) {
    const r = await fetch(`${this.base}/decks/${encodeURIComponent(id)}`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ songs: songs.map((s) => ({ songId: s.id, year: s.year })) }),
    });
    if (!r.ok) throw new Error("save_failed");
    return { deckId: id };
  }
}

const SAMPLE: Omit<ImportedSong, "id">[] = [
  { artist: "Marisa Monte", title: "Ainda Bem", year: 2011 },
  { artist: "Cássia Eller", title: "Malandragem", year: 1990, yearFlag: "Fontes discordam: 1990 / 1999 (regravação)" },
  { artist: "Jota Quest", title: "Dias Melhores", year: 2000 },
  { artist: "Ivan Lins", title: "Novo Tempo", year: 1980 },
  { artist: "Natiruts", title: "Quero Ser Feliz Também", year: 2002, yearFlag: "Só uma fonte encontrada" },
  { artist: "Ana Carolina", title: "Quem de Nós Dois", year: 2003 },
  { artist: "Engenheiros do Hawaii", title: "Infinita Highway", year: 1987 },
  { artist: "Tiê", title: "A Noite", year: 2009, yearFlag: "Versão ao vivo no catálogo" },
];

/** Importador falso: devolve músicas de exemplo com progresso simulado. */
export class MockImportApi implements ImportApi {
  private started = new Map<string, number>();
  async start() {
    const id = `mock-${Math.random().toString(36).slice(2, 8)}`;
    this.started.set(id, Date.now());
    return { id };
  }
  async get(id: string): Promise<ImportJob> {
    const t0 = this.started.get(id) ?? Date.now();
    const progress = Math.min(1, (Date.now() - t0) / 3000);
    const done = Math.round(progress * SAMPLE.length);
    return {
      id,
      status: progress >= 1 ? "done" : "running",
      progress,
      total: SAMPLE.length,
      done,
      songs: progress >= 1 ? SAMPLE.map((s, i) => ({ ...s, id: `imp-${i}` })) : [],
      deckId: id,
    };
  }
  async save(id: string) {
    return { deckId: id };
  }
}

/** Importador do servidor; o falso só com ?mock=1 ou NEXT_PUBLIC_IMPORT_API=mock. */
export function getImportApi(): ImportApi {
  const mock = process.env.NEXT_PUBLIC_IMPORT_API === "mock" || isMockEnabled();
  return mock ? new MockImportApi() : new HttpImportApi();
}
