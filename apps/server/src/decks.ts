import { mkdir, readFile, readdir, rename, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { DECADE_PREFIX, GENRE_PREFIX, GENRES, decadeDeckId, decadeName, decadeOf, genreDeckId, hasEnoughSongs, resolveGenreDeck, RULES, type Song } from "@cronobeat/shared";

export interface DeckSummary {
  id: string;
  name: string;
  count: number;
  /** "catalog": basic e pacotes do catálogo (só leitura); "custom": playlist importada (data/decks). */
  kind: "catalog" | "custom" | "genre" | "decade";
  /** Só em baralhos por gênero/década: false se tem músicas de menos para uma partida. */
  available?: boolean;
  /** Só em baralhos por gênero/década: mínimo de músicas exigido. */
  minSongs?: number;
}

export interface Deck extends DeckSummary {
  songs: Song[];
}

interface DeckFile {
  id: string;
  name: string;
  songs: Song[];
}

export const DECK_ID_RE = /^[a-z0-9][a-z0-9_-]{0,63}$/i;

export class DeckValidationError extends Error {}

/** Valida e normaliza uma lista de músicas vinda de fora (PUT /decks/:id). */
export function validateSongs(input: unknown): Song[] {
  if (!Array.isArray(input)) throw new DeckValidationError("songs deve ser uma lista.");
  if (input.length === 0) throw new DeckValidationError("A lista de músicas está vazia.");
  if (input.length > 2000) throw new DeckValidationError("Músicas demais (máximo 2000).");
  const ids = new Set<string>();
  const thisYear = new Date().getUTCFullYear();
  return input.map((raw, i) => {
    const s = raw as Partial<Song> | null;
    const where = `songs[${i}]`;
    if (!s || typeof s !== "object") throw new DeckValidationError(`${where} inválida.`);
    if (typeof s.id !== "string" || !s.id.trim()) throw new DeckValidationError(`${where}.id obrigatório.`);
    if (ids.has(s.id)) throw new DeckValidationError(`${where}.id repetido: ${s.id}.`);
    ids.add(s.id);
    if (typeof s.artist !== "string" || !s.artist.trim()) throw new DeckValidationError(`${where}.artist obrigatório.`);
    if (typeof s.title !== "string" || !s.title.trim()) throw new DeckValidationError(`${where}.title obrigatório.`);
    if (typeof s.year !== "number" || !Number.isInteger(s.year) || s.year < 1800 || s.year > thisYear + 1) {
      throw new DeckValidationError(`${where}.year inválido.`);
    }
    if (s.deezerId !== undefined && (typeof s.deezerId !== "number" || !Number.isInteger(s.deezerId))) {
      throw new DeckValidationError(`${where}.deezerId inválido.`);
    }
    const song: Song = {
      id: s.id,
      artist: s.artist.trim(),
      title: s.title.trim(),
      year: s.year,
      pack: typeof s.pack === "string" && s.pack ? s.pack : "custom",
      hasPreview: Boolean(s.hasPreview),
    };
    for (const key of ["youtubeId", "youtubeAltId", "isrc", "yearFlag"] as const) {
      const v = s[key];
      if (typeof v === "string" && v) song[key] = v;
    }
    if (typeof s.genre === "string" && s.genre.trim()) song.genre = s.genre.trim();
    if (typeof s.startSeconds === "number" && s.startSeconds >= 0) song.startSeconds = s.startSeconds;
    if (typeof s.deezerId === "number") song.deezerId = s.deezerId;
    if (s.yearSource === "musicbrainz" || s.yearSource === "deezer" || s.yearSource === "manual") {
      song.yearSource = s.yearSource;
    }
    return song;
  });
}

const PACK_NAMES: Record<string, string> = {
  basic: "Básico (catálogo inteiro)",
};

/**
 * Baralhos:
 * - "basic": catálogo inteiro (data/catalog.json, ou o fixture do servidor se ainda não existir);
 * - um pacote do catálogo (ex.: "mpb"): as músicas com esse `pack`;
 * - playlists importadas: arquivos JSON em data/decks/{id}.json ({ id, name, songs }).
 */
export class DeckStore {
  private catalog: Song[] = [];
  private catalogSource = "";
  readonly decksDir: string;

  constructor(
    private dataDir: string,
    private fallbackCatalogFile: string,
  ) {
    this.decksDir = join(dataDir, "decks");
  }

  async init(): Promise<void> {
    await mkdir(this.decksDir, { recursive: true });
    await this.reloadCatalog();
  }

  async reloadCatalog(): Promise<void> {
    const catalogFile = join(this.dataDir, "catalog.json");
    const file = existsSync(catalogFile) ? catalogFile : this.fallbackCatalogFile;
    const parsed = JSON.parse(await readFile(file, "utf8")) as unknown;
    this.catalog = validateSongs(parsed);
    this.catalogSource = file;
  }

  get catalogFile(): string {
    return this.catalogSource;
  }

  private packs(): Map<string, Song[]> {
    const packs = new Map<string, Song[]>();
    for (const s of this.catalog) {
      if (!s.pack || s.pack === "custom" || s.pack === "basic") continue;
      const list = packs.get(s.pack) ?? [];
      list.push(s);
      packs.set(s.pack, list);
    }
    return packs;
  }

  private customFile(id: string): string {
    return join(this.decksDir, `${id.toLowerCase()}.json`);
  }

  private async readCustom(id: string): Promise<DeckFile | undefined> {
    if (!DECK_ID_RE.test(id)) return undefined;
    try {
      const parsed = JSON.parse(await readFile(this.customFile(id), "utf8")) as DeckFile;
      return { id: parsed.id ?? id, name: parsed.name ?? id, songs: validateSongs(parsed.songs) };
    } catch {
      return undefined;
    }
  }

  isCatalogDeck(id: string): boolean {
    return id === "basic" || this.packs().has(id) || id.startsWith(GENRE_PREFIX) || id.startsWith(DECADE_PREFIX);
  }

  /** Baralhos por gênero e por década (só os com ao menos uma música; os com poucas ficam `available: false`). */
  genreDecks(): DeckSummary[] {
    const out: DeckSummary[] = [];
    const summary = (id: string, name: string, count: number, kind: "genre" | "decade"): DeckSummary => ({
      id, name, count, kind, available: hasEnoughSongs(count), minSongs: RULES.minGenreSongs,
    });
    for (const genre of Object.keys(GENRES)) {
      const count = this.catalog.filter((s) => s.genre === genre).length;
      if (count > 0) out.push(summary(genreDeckId(genre), GENRES[genre] as string, count, "genre"));
    }
    out.sort((a, b) => b.count - a.count);
    const decades = new Map<number, number>();
    for (const s of this.catalog) decades.set(decadeOf(s.year), (decades.get(decadeOf(s.year)) ?? 0) + 1);
    for (const d of [...decades.keys()].sort((a, b) => a - b)) out.push(summary(decadeDeckId(d), decadeName(d), decades.get(d) as number, "decade"));
    return out;
  }

  async list(): Promise<DeckSummary[]> {
    const out: DeckSummary[] = [{ id: "basic", name: PACK_NAMES.basic as string, count: this.catalog.length, kind: "catalog" }];
    for (const [id, songs] of this.packs()) out.push({ id, name: PACK_NAMES[id] ?? id, count: songs.length, kind: "catalog" });
    out.push(...this.genreDecks());
    let files: string[] = [];
    try {
      files = (await readdir(this.decksDir)).filter((f) => f.endsWith(".json"));
    } catch {
      files = [];
    }
    for (const f of files.sort()) {
      const deck = await this.readCustom(f.slice(0, -5));
      if (deck) out.push({ id: deck.id, name: deck.name, count: deck.songs.length, kind: "custom" });
    }
    return out;
  }

  async get(id: string): Promise<Deck | undefined> {
    if (id === "basic") return { id, name: PACK_NAMES.basic as string, count: this.catalog.length, kind: "catalog", songs: [...this.catalog] };
    const byGenre = resolveGenreDeck(id, this.catalog);
    if (byGenre) {
      if (byGenre.songs.length === 0) return undefined;
      const kind = id.startsWith(GENRE_PREFIX) ? "genre" : "decade";
      return { id, name: byGenre.name, count: byGenre.songs.length, kind, available: hasEnoughSongs(byGenre.songs.length), minSongs: RULES.minGenreSongs, songs: byGenre.songs };
    }
    const pack = this.packs().get(id);
    if (pack) return { id, name: PACK_NAMES[id] ?? id, count: pack.length, kind: "catalog", songs: [...pack] };
    const custom = await this.readCustom(id);
    if (!custom) return undefined;
    return { ...custom, count: custom.songs.length, kind: "custom" };
  }

  /** Cria ou substitui um baralho importado. Baralhos do catálogo são só leitura. */
  async put(id: string, songs: Song[], name?: string): Promise<Deck> {
    if (!DECK_ID_RE.test(id)) throw new DeckValidationError("id de baralho inválido.");
    if (this.isCatalogDeck(id)) throw new DeckValidationError("Baralhos do catálogo não podem ser alterados por aqui.");
    const previous = await this.readCustom(id);
    const file: DeckFile = { id, name: name?.trim() || previous?.name || id, songs };
    await mkdir(this.decksDir, { recursive: true });
    const target = this.customFile(id);
    const tmp = `${target}.${process.pid}.tmp`;
    await writeFile(tmp, JSON.stringify(file, null, 2), "utf8");
    await rename(tmp, target);
    return { ...file, count: songs.length, kind: "custom" };
  }
}
