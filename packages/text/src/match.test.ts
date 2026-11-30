import { describe, expect, it } from "vitest";
import { matchesAnswer } from "./index.js";

describe("matchesAnswer: acertos", () => {
  it.each([
    // [palpite, alvo]
    ["Evidências", "Evidências"],
    ["evidencias", "Evidências"],
    ["Evidencia", "Evidências"], // grafia sem til
    ["legiao urbna", "Legião Urbana"], // erro de digitação comum
    ["Legiao Urbana", "Legião Urbana"],
    ["Envolve", "Envolver"], // falta uma letra (Anitta)
    ["Tempo Perdidos", "Tempo Perdido"],
    ["Trem bala", "Trem Bala"], // Ana Vilela
    ["Infiel", "Infiel"], // Marília Mendonça
    ["Bum Bum Tam Tam", "Bum Bum Tam Tam"], // MC Fioti
    ["Garota de Ipanema (Ao Vivo)", "Garota de Ipanema"], // palpite com marcador
    ["Chitãozinho e Xororó", "Chitãozinho & Xororó"],
    ["chitaozinho e xororo", "Chitãozinho e Xororó"],
    ["chitaozinho xororo", "Chitãozinho e Xororó"], // partes juntas, sem "e"
    ["xororo", "Chitãozinho e Xororó"], // uma das partes da dupla
    ["simon garfunkel", "Simon & Garfunkel"],
    ["Mutantes", "Os Mutantes"], // sem artigo inicial
    ["Faroeste Caboclo", "Faroeste Caboclo"], // Legião Urbana
  ])("aceita %j para %j", (guess, target) => {
    expect(matchesAnswer(guess, target)).toBe(true);
  });
});

describe("matchesAnswer: erros", () => {
  it.each([
    ["Faroeste", "Faroeste Caboclo"], // parte do título não basta
    ["Oceania", "Oceano"], // decisão: distância 2 em 7 letras fica abaixo de 0,8
    ["Anitta", "Envolver"],
    ["Tempo Perdido", "Pais e Filhos"],
    ["Ana", "Anitta"], // palpite curto e diferente
    ["ban", "A Banda"], // menos de 4 caracteres não entra na regra de artigo
    ["o", "O Mundo"],
    ["Cazuza", "Exagerado"],
  ])("recusa %j para %j", (guess, target) => {
    expect(matchesAnswer(guess, target)).toBe(false);
  });

  it("palpite vazio ou só com espaços é sempre falso", () => {
    expect(matchesAnswer("", "Evidências")).toBe(false);
    expect(matchesAnswer("   ", "Evidências")).toBe(false);
    expect(matchesAnswer("", "")).toBe(false);
  });

  it("palpite que normaliza para vazio é falso", () => {
    expect(matchesAnswer("(Official)", "Evidências")).toBe(false);
  });
});

describe("matchesAnswer: threshold", () => {
  it("respeita o threshold informado", () => {
    // "evidencia" x "evidencias": similaridade 0,9
    expect(matchesAnswer("Evidencia", "Evidências", { threshold: 0.95 })).toBe(false);
    expect(matchesAnswer("Evidencia", "Evidências", { threshold: 0.9 })).toBe(true);
  });

  it("threshold mais alto deixa erros de digitação de fora", () => {
    expect(matchesAnswer("legiao urbna", "Legião Urbana", { threshold: 0.99 })).toBe(false);
  });
});

describe("matchesAnswer: kind", () => {
  it("regra de dupla vale para artista, não para título", () => {
    expect(matchesAnswer("xororo", "Chitãozinho e Xororó", { kind: "artist" })).toBe(true);
    expect(matchesAnswer("Pais", "Pais e Filhos", { kind: "title" })).toBe(false);
    expect(matchesAnswer("pais e filhos", "Pais e Filhos", { kind: "title" })).toBe(true);
    // Artigo inicial continua valendo para título.
    expect(matchesAnswer("leaozinho", "O Leãozinho", { kind: "title" })).toBe(true);
  });
});
