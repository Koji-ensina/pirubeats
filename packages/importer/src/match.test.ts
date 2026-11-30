import { describe, expect, it } from "vitest";
import { fixture } from "./fixtures.js";
import { coreTitle, pickBest } from "./match.js";
import type { DeezerTrack } from "./types.js";

const tracks = (f: string) => fixture<{ data: DeezerTrack[] }>(f).data;

describe("escolha de candidato", () => {
  it("prefere a faixa de estúdio à versão ao vivo, karaokê e cover", () => {
    const best = pickBest({ artist: "Caetano Veloso", title: "Sozinho" }, tracks("deezer-search-sozinho.json"));
    expect(best?.track.isrc).toBe("BR3UN2400039");
    expect(best?.track.title).toBe("Sozinho");
  });

  it("prefere 'Pais e Filhos' original a '(Ao Vivo)' e à medley, mesmo com grafia 'Legiao'", () => {
    const best = pickBest({ artist: "Legião Urbana", title: "Pais e Filhos" }, tracks("deezer-search-paisefilhos.json"));
    expect(best?.track.isrc).toBe("BREMI8900064");
  });

  it("aceita a versão ao vivo quando o usuário pede ao vivo", () => {
    const best = pickBest({ artist: "Caetano Veloso", title: "Sozinho (Ao Vivo)" }, tracks("deezer-search-sozinho.json"));
    expect(best?.track.isrc).toBe("BRPGD9800678");
  });

  it("devolve null quando nenhum candidato parece a música", () => {
    expect(pickBest({ artist: "Caetano Veloso", title: "Sozinho" }, tracks("deezer-search-oceano.json"))).toBeNull();
    expect(pickBest({ artist: "Fulano", title: "Inexistente Total" }, tracks("deezer-search-sozinho.json"))).toBeNull();
  });

  it("entre gravações iguais do mesmo artista escolhe a mais popular", () => {
    const best = pickBest({ artist: "Djavan", title: "Oceano" }, tracks("deezer-search-oceano.json"));
    expect(best?.track.title).toBe("Oceano");
    expect(best?.penalty).toBe(0);
  });

  it("coreTitle remove versão e parênteses", () => {
    expect(coreTitle("Sozinho (Ao Vivo)")).toBe("Sozinho");
    expect(coreTitle("Asa Branca - Remastered 2011")).toBe("Asa Branca");
  });
});
