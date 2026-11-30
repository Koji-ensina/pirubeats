import { describe, expect, it } from "vitest";
import { MusicBrainzClient } from "./musicbrainz.js";
import { decideYear } from "./year.js";
import { fakeFetch, fixture, json } from "./fixtures.js";

const base = { mbReachable: true, mbFound: true, hasIsrc: true, trackText: "Oceano Djavan" };

describe("regra do ano", () => {
  it("fica com o mais antigo entre MusicBrainz e Deezer", () => {
    expect(decideYear({ ...base, mbYear: 1989, deezerYear: 1999 })).toMatchObject({ year: 1989, yearSource: "musicbrainz" });
    expect(decideYear({ ...base, mbYear: 1990, deezerYear: 1989 })).toMatchObject({ year: 1989, yearSource: "deezer" });
  });

  it("empate favorece o MusicBrainz e não gera flag", () => {
    expect(decideYear({ ...base, mbYear: 1989, deezerYear: 1989 })).toEqual({ year: 1989, yearSource: "musicbrainz", yearFlag: undefined });
  });

  it("diferença de 1 ano não gera flag; mais de 1 gera", () => {
    expect(decideYear({ ...base, mbYear: 1989, deezerYear: 1990 }).yearFlag).toBeUndefined();
    expect(decideYear({ ...base, mbYear: 1989, deezerYear: 1999 }).yearFlag).toMatch(/discordam/);
  });

  it("sinaliza título ao vivo / remaster / versão / regravação", () => {
    for (const t of ["Sozinho (Ao Vivo)", "Asa Branca - Remastered 2011", "Música (Versão 2020)", "Música (Regravação)"]) {
      expect(decideYear({ ...base, mbYear: 1980, deezerYear: 1980, trackText: t }).yearFlag, t).toMatch(/versão/);
    }
  });

  it("sinaliza ausência de ISRC e MusicBrainz sem resultado", () => {
    expect(decideYear({ ...base, hasIsrc: false, mbYear: 1980, deezerYear: 1980 }).yearFlag).toMatch(/sem ISRC/);
    const d = decideYear({ ...base, mbFound: false, mbYear: undefined, deezerYear: 1985 });
    expect(d).toMatchObject({ year: 1985, yearSource: "deezer" });
    expect(d.yearFlag).toMatch(/não achou/);
  });

  it("MusicBrainz fora do ar: usa o Deezer e sinaliza", () => {
    const d = decideYear({ ...base, mbReachable: false, mbFound: false, deezerYear: 1985 });
    expect(d.yearFlag).toMatch(/indisponível/);
  });

  it("álbum de coletânea só pesa quando o ano veio do Deezer", () => {
    const d = decideYear({ ...base, mbFound: false, deezerYear: 2005, albumTitle: "Grandes Sucessos" });
    expect(d.yearFlag).toMatch(/coletânea/);
  });

  it("sem nenhuma fonte, sem ano", () => {
    expect(decideYear({ ...base, mbFound: false }).year).toBeUndefined();
  });
});

describe("MusicBrainz (respostas gravadas)", () => {
  const noWait = async () => {};
  it("ano por ISRC = menor data entre gravações e lançamentos", async () => {
    const calls: string[] = [];
    const mb = new MusicBrainzClient(fakeFetch([["/isrc/BRSME8900064", () => json(fixture("musicbrainz-isrc-oceano.json"))]], calls), {
      minIntervalMs: 0,
      wait: noWait,
    });
    expect(await mb.yearByIsrc("BRSME8900064")).toEqual({ reachable: true, found: true, year: 1989 });
    expect(calls[0]).toContain("inc=releases&fmt=json");
  });

  it("ISRC desconhecido (404) = alcançável mas não achou", async () => {
    const mb = new MusicBrainzClient(fakeFetch([["/isrc/", () => new Response("{}", { status: 404 })]]), { minIntervalMs: 0, wait: noWait });
    expect(await mb.yearByIsrc("XX0000000000")).toEqual({ reachable: true, found: false, year: undefined });
  });

  it("plano B por artista+título ignora score baixo e artista diferente", async () => {
    const mb = new MusicBrainzClient(fakeFetch([["/recording?", () => json(fixture("musicbrainz-search-sozinho.json"))]]), {
      minIntervalMs: 0,
      wait: noWait,
    });
    expect(await mb.yearByArtistTitle("Caetano Veloso", "Sozinho")).toMatchObject({ found: true, year: 1998 });
  });

  it("respeita 503 com Retry-After e tenta de novo", async () => {
    let n = 0;
    const waits: number[] = [];
    const mb = new MusicBrainzClient(
      fakeFetch([
        [
          "/isrc/",
          () => (n++ === 0 ? new Response("busy", { status: 503, headers: { "retry-after": "2" } }) : json(fixture("musicbrainz-isrc-oceano.json"))),
        ],
      ]),
      { minIntervalMs: 0, wait: async (ms) => void waits.push(ms) },
    );
    expect((await mb.yearByIsrc("BRSME8900064")).year).toBe(1989);
    expect(n).toBe(2);
  });

  it("desliga sozinho depois de falhas seguidas (rede bloqueada)", async () => {
    let n = 0;
    const mb = new MusicBrainzClient(
      async () => {
        n++;
        throw new Error("timeout");
      },
      { minIntervalMs: 0, wait: noWait, maxConsecutiveFailures: 2 },
    );
    expect((await mb.yearByIsrc("A")).reachable).toBe(false);
    expect((await mb.yearByIsrc("B")).reachable).toBe(false);
    const before = n;
    expect((await mb.yearByIsrc("C")).reachable).toBe(false);
    expect(mb.disabled).toBe(true);
    expect(n).toBe(before);
  });
});
