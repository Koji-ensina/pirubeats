import "./ipcGuard.test-setup.js";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Song } from "@cronobeat/shared";
import { startApp, type RunningApp } from "./app.js";
import type { ImportFn } from "./imports.js";

const song = (id: string, year: number, extra: Partial<Song> = {}): Song => ({
  id,
  artist: `Artista ${id}`,
  title: `Música ${id}`,
  year,
  pack: "custom",
  deezerId: 100 + year,
  hasPreview: true,
  isrc: `BRXXX${year}`,
  ...extra,
});

/** Importador falso: avança o progresso e devolve 3 músicas (uma duvidosa). */
const fakeImporter: ImportFn = async (_input, opts) => {
  opts.onProgress?.({ done: 0, total: 3 });
  await new Promise((r) => setTimeout(r, 20));
  opts.onProgress?.({ done: 2, total: 3 });
  return {
    songs: [song("a", 1990), song("b", 2001, { yearFlag: "Fontes discordam" }), song("c", 2015)],
    unmatched: ["Ninguém - Nada"],
  };
};

let app: RunningApp;
let dataDir: string;
let base: string;

beforeEach(async () => {
  dataDir = await mkdtemp(join(tmpdir(), "cronobeat-import-"));
  app = await startApp({ port: 0, dataDir, importer: fakeImporter, tickMs: 25 });
  base = `http://localhost:${app.port}`;
});

afterEach(async () => {
  await app.close();
  await rm(dataDir, { recursive: true, force: true });
});

async function waitDone(id: string) {
  for (let i = 0; i < 50; i++) {
    const job = await (await fetch(`${base}/import/${id}`)).json();
    if (job.status !== "running") return job;
    await new Promise((r) => setTimeout(r, 20));
  }
  throw new Error("importação não terminou");
}

describe("importar playlist", () => {
  it("importa, revisa anos, salva o baralho e grava a correção", async () => {
    const start = await fetch(`${base}/import`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ source: "Artista a - Música a" }),
    });
    expect(start.status).toBe(202);
    const { id } = await start.json();
    expect(id).toMatch(/^pl-/);

    const job = await waitDone(id);
    expect(job).toMatchObject({ status: "done", progress: 1, total: 3, deckId: id, unmatched: ["Ninguém - Nada"] });
    expect(job.songs).toHaveLength(3);
    expect(job.songs[1]).toMatchObject({ id: "b", yearFlag: "Fontes discordam" });

    // O anfitrião tira a "c" e corrige o ano da "b".
    const put = await fetch(`${base}/decks/${id}`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ songs: [{ songId: "a", year: 1990 }, { songId: "b", year: 1999 }] }),
    });
    expect(put.status).toBe(200);
    expect(await put.json()).toMatchObject({ id, count: 2, kind: "custom" });

    const deck = await (await fetch(`${base}/decks/${id}`)).json();
    expect(deck.songs.map((s: Song) => [s.id, s.year, s.yearFlag])).toEqual([
      ["a", 1990, undefined],
      ["b", 1999, undefined],
    ]);
    const decks = await (await fetch(`${base}/decks`)).json();
    expect(decks.some((d: { id: string }) => d.id === id)).toBe(true);

    const overrides = JSON.parse(await readFile(join(dataDir, "year-overrides.json"), "utf8"));
    expect(overrides.BRXXX2001).toMatchObject({ year: 1999, artist: "Artista b" });
    expect(overrides.BRXXX1990).toBeUndefined();
  });

  it("recusa corpo vazio, job inexistente e revisão de job desconhecido", async () => {
    const bad = await fetch(`${base}/import`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
    expect(bad.status).toBe(400);
    expect((await fetch(`${base}/import/pl-nada`)).status).toBe(404);
    const put = await fetch(`${base}/decks/pl-nada`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ songs: [{ songId: "a", year: 1990 }] }),
    });
    expect(put.status).toBe(404);
  });

  it("erro do importador vira status error com mensagem", async () => {
    await app.close();
    app = await startApp({ port: 0, dataDir, importer: async () => { throw new Error("Playlist privada"); }, tickMs: 25 });
    base = `http://localhost:${app.port}`;
    const { id } = await (
      await fetch(`${base}/import`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ source: "x" }) })
    ).json();
    const job = await waitDone(id);
    expect(job).toMatchObject({ status: "error", error: "Playlist privada" });
  });
});
