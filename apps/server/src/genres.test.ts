import { describe, expect, it } from "vitest";
import { RULES, type Song } from "@cronobeat/shared";
import { DeckStore } from "./decks.js";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

function song(i: number, genre: string | undefined, year: number): Song {
  return { id: `s${i}`, artist: `A${i}`, title: `T${i}`, year, pack: "pop-internacional", hasPreview: true, ...(genre ? { genre } : {}) };
}

async function store(songs: Song[]) {
  const dir = await mkdtemp(join(tmpdir(), "genres-"));
  await writeFile(join(dir, "catalog.json"), JSON.stringify(songs));
  const s = new DeckStore(dir, join(dir, "nope.json"));
  await s.init();
  return { s, done: () => rm(dir, { recursive: true, force: true }) };
}

describe("baralhos por gênero", () => {
  const songs: Song[] = [
    ...Array.from({ length: RULES.minGenreSongs }, (_, i) => song(i, "rock", 1985)),
    ...Array.from({ length: RULES.minGenreSongs - 1 }, (_, i) => song(100 + i, "funk", 2010)),
    song(200, undefined, 1993),
  ];

  it("filtra por gênero e conta as músicas", async () => {
    const { s, done } = await store(songs);
    const rock = await s.get("genre:rock");
    expect(rock?.count).toBe(RULES.minGenreSongs);
    expect(rock?.songs.every((x) => x.genre === "rock")).toBe(true);
    expect(rock?.available).toBe(true);
    expect((await s.get("basic"))?.count).toBe(songs.length);
    expect(await s.get("genre:inexistente")).toBeUndefined();
    expect(await s.get("genre:mpb")).toBeUndefined();
    await done();
  });

  it("marca gênero com poucas músicas como indisponível", async () => {
    const { s, done } = await store(songs);
    const funk = (await s.list()).find((d) => d.id === "genre:funk");
    expect(funk).toMatchObject({ kind: "genre", count: RULES.minGenreSongs - 1, available: false, minSongs: RULES.minGenreSongs });
    const rock = (await s.list()).find((d) => d.id === "genre:rock");
    expect(rock?.available).toBe(true);
    await done();
  });

  it("filtra por década e mantém o básico", async () => {
    const { s, done } = await store(songs);
    const list = await s.list();
    expect(list[0]?.id).toBe("basic");
    expect(list.find((d) => d.id === "decade:1980")).toMatchObject({ name: "Anos 80", count: RULES.minGenreSongs, available: true });
    expect((await s.get("decade:1990"))?.count).toBe(1);
    expect(s.isCatalogDeck("genre:rock")).toBe(true);
    await done();
  });
});
