import { describe, expect, it } from "vitest";
import { DeezerClient } from "./deezer.js";
import { fakeFetch, fixture, json } from "./fixtures.js";
import { RateLimiter } from "./http.js";
import { importPlaylist } from "./import.js";
import { MusicBrainzClient } from "./musicbrainz.js";
import { YearOverrides } from "./overrides.js";
import { parsePlaylistInput, parseTextLine } from "./parse.js";
import { parseYouTubePlaylistHtml } from "./youtube.js";

const noWait = async () => {};

function setup(extra: [string | RegExp, () => Response][] = [], calls: string[] = []) {
  const f = fakeFetch(
    [
      ...extra,
      [/search\?q=.*Oceano/, () => json(fixture("deezer-search-oceano.json"))],
      [/search\?q=.*Sozinho/, () => json(fixture("deezer-search-sozinho.json"))],
      ["/track/", () => json(fixture("deezer-track-oceano.json"))],
      ["/isrc/BRSME8900064", () => json(fixture("musicbrainz-isrc-oceano.json"))],
      ["/isrc/", () => new Response("{}", { status: 404 })],
      ["/recording?", () => json({ recordings: [] })],
    ],
    calls,
  );
  return {
    fetch: f,
    deezer: new DeezerClient(f, { minIntervalMs: 0, wait: noWait }),
    musicbrainz: new MusicBrainzClient(f, { minIntervalMs: 0, wait: noWait }),
  };
}

describe("parsePlaylistInput", () => {
  it("reconhece links do Deezer, inclusive com idioma", async () => {
    expect(await parsePlaylistInput("https://www.deezer.com/br/playlist/1313621735")).toEqual({ kind: "deezer", playlistId: "1313621735" });
    expect(await parsePlaylistInput("https://deezer.com/playlist/42?utm_source=x")).toEqual({ kind: "deezer", playlistId: "42" });
  });

  it("resolve link curto do Deezer pelo redirecionamento", async () => {
    const f = fakeFetch([
      ["link.deezer.com/s/abc", () => new Response(null, { status: 302, headers: { location: "https://www.deezer.com/br/playlist/777?x=1" } })],
    ]);
    expect(await parsePlaylistInput("https://link.deezer.com/s/abc", { fetch: f })).toEqual({ kind: "deezer", playlistId: "777" });
  });

  it("reconhece playlist do YouTube e do YouTube Music", async () => {
    expect(await parsePlaylistInput("https://www.youtube.com/playlist?list=PLabc_12-3")).toEqual({ kind: "youtube", playlistId: "PLabc_12-3" });
    expect(await parsePlaylistInput("https://music.youtube.com/watch?v=xyz&list=RDAMabc")).toEqual({ kind: "youtube", playlistId: "RDAMabc" });
    await expect(parsePlaylistInput("https://www.youtube.com/watch?v=xyz")).rejects.toThrow(/playlist/);
  });

  it("lê texto: numeração, travessões e limite de 200", async () => {
    const r = await parsePlaylistInput("1. Djavan - Oceano\n02) Legião Urbana – Pais e Filhos\n- Caetano — Sozinho\n\n99 - Toto - Africa");
    expect(r.kind).toBe("text");
    if (r.kind !== "text") return;
    expect(r.queries.map((q) => [q.artist, q.title])).toEqual([
      ["Djavan", "Oceano"],
      ["Legião Urbana", "Pais e Filhos"],
      ["Caetano", "Sozinho"],
      ["Toto", "Africa"],
    ]);
    const big = await parsePlaylistInput(Array.from({ length: 250 }, (_, i) => `A${i} - B${i}`).join("\n"));
    expect(big.kind === "text" && big.queries.length).toBe(200);
  });

  it("'99 - Toto' sem outro separador não perde o 99", () => {
    expect(parseTextLine("99 - Toto")).toMatchObject({ artist: "99", title: "Toto" });
  });

  it("entrada vazia dá erro claro", async () => {
    await expect(parsePlaylistInput("  \n ")).rejects.toThrow(/vazia/);
  });
});

describe("limite de taxa", () => {
  it("espaça as requisições no mínimo pelo intervalo", async () => {
    let t = 0;
    const waits: number[] = [];
    const rl = new RateLimiter(1000, () => t, async (ms) => void (waits.push(ms), (t += ms)));
    const stamps: number[] = [];
    await Promise.all([1, 2, 3].map(() => rl.schedule(async () => void stamps.push(t))));
    expect(stamps[1]! - stamps[0]!).toBeGreaterThanOrEqual(1000);
    expect(stamps[2]! - stamps[1]!).toBeGreaterThanOrEqual(1000);
  });
});

describe("importPlaylist", () => {
  it("texto: casa, acha o ano mais antigo e não aplica flag quando tudo bate", async () => {
    const s = setup();
    const progress: number[] = [];
    const { songs, unmatched } = await importPlaylist("Djavan - Oceano", {
      ...s,
      overrides: new YearOverrides(),
      onProgress: (p) => progress.push(p.done),
    });
    expect(unmatched).toEqual([]);
    expect(songs).toHaveLength(1);
    expect(songs[0]).toMatchObject({
      id: "djavan-oceano",
      artist: "Djavan",
      title: "Oceano",
      year: 1989,
      pack: "custom",
      deezerId: 74617609,
      hasPreview: true,
      isrc: "BRSME8900064",
      yearSource: "musicbrainz",
    });
    expect(songs[0]!.yearFlag).toBeUndefined();
    expect(progress.at(-1)).toBe(1);
  });

  it("aceita 'Música - Artista' decidindo pelo Deezer", async () => {
    const s = setup();
    const { songs } = await importPlaylist("Oceano - Djavan", { ...s, overrides: new YearOverrides() });
    expect(songs[0]).toMatchObject({ artist: "Djavan", title: "Oceano" });
  });

  it("o que não casa vai para unmatched", async () => {
    const s = setup([[/search\?q=.*Zzz/, () => json({ data: [] })]]);
    const { songs, unmatched } = await importPlaylist("Fulano - Zzz Inexistente", { ...s, overrides: new YearOverrides() });
    expect(songs).toEqual([]);
    expect(unmatched).toEqual(["Fulano - Zzz Inexistente"]);
  });

  it("MusicBrainz fora do ar: usa o ano do Deezer e marca a flag", async () => {
    const s = setup();
    const mb = new MusicBrainzClient(
      async (u, i) => {
        if (u.includes("musicbrainz")) throw new Error("timeout");
        return s.fetch(u, i);
      },
      { minIntervalMs: 0, wait: noWait },
    );
    const { songs } = await importPlaylist("Djavan - Oceano", { ...s, musicbrainz: mb, overrides: new YearOverrides() });
    expect(songs[0]).toMatchObject({ year: 1989, yearSource: "deezer" });
    expect(songs[0]!.yearFlag).toMatch(/indisponível/);
  });

  it("aplica correções de ano salvas e limpa a flag", async () => {
    const s = setup();
    const ov = new YearOverrides();
    ov.set({ isrc: "BRSME8900064", artist: "Djavan", title: "Oceano" }, 1990, "teste");
    const { songs } = await importPlaylist("Djavan - Oceano", { ...s, overrides: ov });
    expect(songs[0]).toMatchObject({ year: 1990, yearSource: "manual" });
    expect(songs[0]!.yearFlag).toBeUndefined();
  });

  it("playlist do Deezer paginada", async () => {
    const t = fixture("deezer-track-oceano.json");
    const calls: string[] = [];
    const s = setup(
      [
        [/playlist\/9\/tracks\?limit=100&index=0/, () => json({ data: [t], next: "x", total: 2 })],
        [/playlist\/9\/tracks\?limit=100&index=1/, () => json({ data: [{ ...t, id: 5, title: "Outra", title_short: "Outra", isrc: "BRX000000001" }], total: 2 })],
      ],
      calls,
    );
    const { songs } = await importPlaylist("https://www.deezer.com/playlist/9", { ...s, overrides: new YearOverrides() });
    expect(songs.map((x) => x.title)).toEqual(["Oceano", "Outra"]);
    expect(calls.filter((c) => c.includes("/playlist/9/tracks"))).toHaveLength(2);
  });
});

describe("YearOverrides", () => {
  it("usa ISRC como chave, ou slug sem ISRC", () => {
    expect(YearOverrides.keyFor({ isrc: "br-x", artist: "A", title: "B" })).toBe("BR-X");
    expect(YearOverrides.keyFor({ artist: "Legião Urbana", title: "Pais e Filhos" })).toBe("legiao-urbana-pais-e-filhos");
  });
});

describe("YouTube", () => {
  it("extrai itens do ytInitialData", () => {
    const data = { contents: [{ playlistVideoRenderer: { title: { runs: [{ text: "Djavan - Oceano (Official Video)" }] }, shortBylineText: { runs: [{ text: "Djavan" }] } } }] };
    const html = `<script>var ytInitialData = ${JSON.stringify(data)};</script>`;
    expect(parseYouTubePlaylistHtml(html)).toEqual([{ title: "Djavan - Oceano (Official Video)", channel: "Djavan" }]);
  });
});
