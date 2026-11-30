import { describe, expect, it } from "vitest";
import { cleanYouTubeTitle, slugify } from "./index.js";

describe("cleanYouTubeTitle: artista - título", () => {
  it.each([
    ["Anitta - Envolver (Official Music Video)", undefined, "Anitta", "Envolver"],
    ["Anitta - Envolver", undefined, "Anitta", "Envolver"],
    ["Marília Mendonça – Infiel (Ao Vivo)", undefined, "Marília Mendonça", "Infiel"],
    ["Cazuza - Exagerado (Áudio Oficial)", undefined, "Cazuza", "Exagerado"],
    ["Ana Carolina - Garganta (Visualizer)", undefined, "Ana Carolina", "Garganta"],
    ["Gilberto Gil - Aquele Abraço (Official Audio)", undefined, "Gilberto Gil", "Aquele Abraço"],
    ["Raul Seixas — Maluco Beleza", undefined, "Raul Seixas", "Maluco Beleza"],
    ["MC Kevinho - Olha a Explosão (Official Music Video)", undefined, "MC Kevinho", "Olha a Explosão"],
    ["Ratos de Porão - Sistema Nervoso | Ao Vivo", undefined, "Ratos de Porão", "Sistema Nervoso"],
    ["Dua Lipa - Levitating (Official Music Video) ft. DaBaby", undefined, "Dua Lipa", "Levitating"],
    ["Queen - Bohemian Rhapsody (Official Video Remastered)", undefined, "Queen", "Bohemian Rhapsody"],
    ["Chico Buarque - Cálice (Ao Vivo) feat. Milton", undefined, "Chico Buarque", "Cálice"],
    ["Tim Maia - Azul da Cor do Mar (Lyric Video) [HD]", undefined, "Tim Maia", "Azul da Cor do Mar"],
    ["Olodum - Faraó (Divindade do Egito) (Official Video)", undefined, "Olodum", "Faraó (Divindade do Egito)"],
    ["Ludmilla - Hello (feat. Anitta)", undefined, "Ludmilla", "Hello"],
    ["Anitta - Envolver Official Music Video", undefined, "Anitta", "Envolver"],
  ])("%j", (raw, channel, artist, title) => {
    expect(cleanYouTubeTitle(raw, channel)).toEqual({ artist, title });
  });
});

describe("cleanYouTubeTitle: canal decide a ordem", () => {
  it("'Tempo Perdido - Legião Urbana' com canal Legião Urbana: o canal é o artista", () => {
    expect(cleanYouTubeTitle("Tempo Perdido - Legião Urbana", "Legião Urbana")).toEqual({
      artist: "Legião Urbana",
      title: "Tempo Perdido",
    });
  });

  it("canal com sufixo VEVO ou 'Oficial' também conta", () => {
    expect(cleanYouTubeTitle("Tempo Perdido - Legião Urbana", "LegiaoUrbanaVEVO")).toEqual({
      artist: "Legião Urbana",
      title: "Tempo Perdido",
    });
    expect(cleanYouTubeTitle("Legião Urbana - Tempo Perdido", "Legião Urbana Oficial")).toEqual({
      artist: "Legião Urbana",
      title: "Tempo Perdido",
    });
  });

  it("canal que não bate com nenhum lado: o primeiro lado é o artista", () => {
    expect(cleanYouTubeTitle("Hello - Adele", "Canal Qualquer")).toEqual({
      artist: "Hello",
      title: "Adele",
    });
  });

  it("sem canal, 'Hello - Adele' fica como o padrão (primeiro lado é o artista)", () => {
    expect(cleanYouTubeTitle("Hello - Adele")).toEqual({ artist: "Hello", title: "Adele" });
  });

  it("canal bate com o primeiro lado: o primeiro é o artista", () => {
    expect(cleanYouTubeTitle("Chitãozinho e Xororó - Evidências (Lyric Video)", "Chitãozinho & Xororó")).toEqual({
      artist: "Chitãozinho e Xororó",
      title: "Evidências",
    });
  });
});

describe("cleanYouTubeTitle: aspas e canais automáticos", () => {
  it('Djavan "Oceano" -> artista Djavan, título Oceano', () => {
    expect(cleanYouTubeTitle('Djavan "Oceano"')).toEqual({ artist: "Djavan", title: "Oceano" });
  });

  it("aspas tipográficas também funcionam", () => {
    expect(cleanYouTubeTitle("Djavan “Oceano” (Official Video)")).toEqual({
      artist: "Djavan",
      title: "Oceano",
    });
  });

  it("canal 'Artista - Topic': o título inteiro é a música", () => {
    expect(cleanYouTubeTitle("Oceano", "Djavan - Topic")).toEqual({ artist: "Djavan", title: "Oceano" });
  });

  it("canal 'Topic' com título 'Artista - Música' usa a peça que bate com o canal", () => {
    expect(cleanYouTubeTitle("Djavan - Oceano", "Djavan - Topic")).toEqual({
      artist: "Djavan",
      title: "Oceano",
    });
  });

  it("canal 'ArtistaVEVO' com título sem separador: o artista é o canal", () => {
    expect(cleanYouTubeTitle("Envolver (Official Video)", "AnittaVEVO")).toEqual({
      artist: "Anitta",
      title: "Envolver",
    });
  });
});

describe("cleanYouTubeTitle: retorna null", () => {
  it.each([
    ["", undefined],
    ["   ", undefined],
    ["(Official Video)", undefined],
    ["Ratinho - Lyric Video", undefined], // só um lado depois de tirar marcadores
    ["Título sem separador", "Canal Comum"], // canal comum não vira artista
    ["Oceano", "Djavan"], // sem separador e canal não é de música automática
  ])("%j (canal %j)", (raw, channel) => {
    expect(cleanYouTubeTitle(raw, channel)).toBeNull();
  });
});

describe("slugify", () => {
  it.each([
    ["Djavan", "Oceano", "djavan-oceano"],
    ["Legião Urbana", "Tempo Perdido", "legiao-urbana-tempo-perdido"],
    ["Chitãozinho & Xororó", "Evidências", "chitaozinho-e-xororo-evidencias"],
    ["Marília Mendonça", "Infiel", "marilia-mendonca-infiel"],
    ["Ratos de Porão", "Sistema Nervoso", "ratos-de-porao-sistema-nervoso"],
    ["Dua Lipa", "Don't Start Now", "dua-lipa-dont-start-now"],
    ["Anitta", "Envolver (Official Video)", "anitta-envolver"],
  ])("slugify(%j, %j) = %j", (artist, title, expected) => {
    expect(slugify(artist, title)).toBe(expected);
  });
});
