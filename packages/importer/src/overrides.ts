import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import type { Song } from "@cronobeat/shared";
import { slugify } from "./textShim.js";

export interface YearOverride {
  year: number;
  /** Só para leitura humana do arquivo. */
  artist?: string;
  title?: string;
  note?: string;
}

export const DEFAULT_OVERRIDES_PATH = fileURLToPath(new URL("../../../data/year-overrides.json", import.meta.url));

/** Correções de ano feitas à mão. Chave: ISRC, ou slug "artista-titulo" quando não há ISRC. */
export class YearOverrides {
  private map: Record<string, YearOverride> = {};

  /** Sem `path`, fica só em memória. */
  constructor(private readonly path?: string) {
    if (path && existsSync(path)) {
      const raw = readFileSync(path, "utf8").trim();
      if (raw) this.map = JSON.parse(raw) as Record<string, YearOverride>;
    }
  }

  static load(path: string = DEFAULT_OVERRIDES_PATH): YearOverrides {
    return new YearOverrides(path);
  }

  static keyFor(song: Pick<Song, "isrc" | "artist" | "title">): string {
    return song.isrc ? song.isrc.toUpperCase() : slugify(`${song.artist} ${song.title}`);
  }

  get(song: Pick<Song, "isrc" | "artist" | "title">): YearOverride | undefined {
    return this.map[YearOverrides.keyFor(song)] ?? this.map[slugify(`${song.artist} ${song.title}`)];
  }

  set(song: Pick<Song, "isrc" | "artist" | "title">, year: number, note?: string): void {
    this.map[YearOverrides.keyFor(song)] = { year, artist: song.artist, title: song.title, ...(note ? { note } : {}) };
  }

  delete(song: Pick<Song, "isrc" | "artist" | "title">): void {
    delete this.map[YearOverrides.keyFor(song)];
  }

  entries(): [string, YearOverride][] {
    return Object.entries(this.map);
  }

  save(): void {
    if (!this.path) return;
    mkdirSync(dirname(this.path), { recursive: true });
    const sorted = Object.fromEntries(Object.entries(this.map).sort(([a], [b]) => a.localeCompare(b)));
    writeFileSync(this.path, JSON.stringify(sorted, null, 2) + "\n");
  }

  /** Aplica a correção (se houver) e devolve a música; correção limpa o `yearFlag`. */
  apply(song: Song): Song {
    const o = this.get(song);
    if (!o) return song;
    const { yearFlag: _drop, ...rest } = song;
    return { ...rest, year: o.year, yearSource: "manual" };
  }
}
