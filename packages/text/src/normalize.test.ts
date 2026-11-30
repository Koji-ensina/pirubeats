import { describe, expect, it } from "vitest";
import { normalize, similarity } from "./index.js";

describe("normalize", () => {
  it.each([
    ["Evidências", "evidencias"],
    ["Legião Urbana", "legiao urbana"],
    ["Cálice", "calice"],
    ["Ação", "acao"],
    ["Chitãozinho & Xororó", "chitaozinho e xororo"],
    ["Simon & Garfunkel", "simon e garfunkel"],
    ["Marília Mendonça", "marilia mendonca"],
    ["Don't Stop Me Now", "dont stop me now"],
    ["Rock'n'Roll", "rocknroll"],
    ["Dói-Dói", "doi doi"],
    ["  Tempo   Perdido  ", "tempo perdido"],
    ["", ""],
  ])("normaliza %j para %j", (input, expected) => {
    expect(normalize(input)).toBe(expected);
  });

  it.each([
    ["Faroeste Caboclo (Ao Vivo)", "faroeste caboclo"],
    ["Oceano [Remastered 2011]", "oceano"],
    ["Cálice (feat. Chico Buarque)", "calice"],
    ["Dança da Vassoura feat. Fulano", "danca da vassoura"],
    ["Ai Se Eu Te Pego part. Michel Teló", "ai se eu te pego"],
    ["Pais e Filhos - Remastered 2011", "pais e filhos"],
    ["Bohemian Rhapsody - Remastered 2011", "bohemian rhapsody"],
    ["Yesterday - Live at Wembley", "yesterday"],
    ["Garota de Ipanema (Live)", "garota de ipanema"],
  ])("remove marcadores de %j", (input, expected) => {
    expect(normalize(input)).toBe(expected);
  });

  it("não confunde 'part' e 'feat' no meio de palavras ou sem ponto", () => {
    expect(normalize("Part of Me")).toBe("part of me");
    expect(normalize("Featherstone")).toBe("featherstone");
  });

  it("não remove 'Tempo Perdido - Legião Urbana' (o hífen não é sufixo de versão)", () => {
    expect(normalize("Tempo Perdido - Legião Urbana")).toBe("tempo perdido legiao urbana");
  });

  it("é idempotente", () => {
    for (const s of ["Chitãozinho & Xororó (Ao Vivo)", "Evidências - Remastered", "Dói-Dói"]) {
      expect(normalize(normalize(s))).toBe(normalize(s));
    }
  });
});

describe("similarity", () => {
  it("dá 1 para textos iguais depois de normalizar", () => {
    expect(similarity("Evidencias", "Evidências")).toBe(1);
    expect(similarity("Evidencia", "Evidências")).toBeCloseTo(0.9, 10);
    expect(similarity("Oceano", "oceano (Official)")).toBe(1);
  });

  it("dá 0 quando algum dos lados fica vazio, inclusive os dois", () => {
    expect(similarity("", "Oceano")).toBe(0);
    expect(similarity("Oceano", "   ")).toBe(0);
    expect(similarity("", "")).toBe(0);
    expect(similarity("(  )", "[]")).toBe(0);
  });

  it("dá valor alto para erro de digitação", () => {
    expect(similarity("legiao urbna", "Legião Urbana")).toBeGreaterThan(0.9);
  });

  it("calcula 1 - distância/maior tamanho (Oceano x Oceania = 1 - 2/7)", () => {
    expect(similarity("Oceano", "Oceania")).toBeCloseTo(1 - 2 / 7, 10);
  });

  it("é simétrica", () => {
    expect(similarity("Tempo Perdido", "Tempo Perdid")).toBe(similarity("Tempo Perdid", "Tempo Perdido"));
  });
});
