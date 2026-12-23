import { describe, expect, it } from "vitest";
import { GENRES } from "./genres";
import { SLIDE_LIMITS } from "./types";

/** Régua de qualidade do conteúdo: quem cria ou revisa gêneros precisa deixar tudo isto verde. */
const MIN = { themes: 20, twists: 16, prompts: 12, stories: 4 };

const dup = (list: string[]) => list.filter((x, i) => list.findIndex((y) => y.toLowerCase() === x.toLowerCase()) !== i);
const SINGLE_EMOJI = /^\p{Extended_Pictographic}(\u200d\p{Extended_Pictographic}|\ufe0f|\u{1F3FB}-\u{1F3FF}|[\u{1F3FB}-\u{1F3FF}])*$/u;

describe("conteúdo dos gêneros", () => {
  it("tem ids únicos e pelo menos 8 gêneros", () => {
    const ids = GENRES.map((g) => g.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(GENRES.length).toBeGreaterThanOrEqual(8);
    for (const id of ids) expect(id).toMatch(/^[a-z]+(-[a-z]+)*$/);
  });

  for (const g of GENRES) {
    describe(g.name, () => {
      it("tem nome, emoji e apresentação", () => {
        expect(g.name.length).toBeGreaterThan(2);
        expect(g.emoji).toMatch(SINGLE_EMOJI);
        expect(g.blurb.length).toBeGreaterThan(20);
        expect(g.blurb.length).toBeLessThanOrEqual(140);
      });

      it(`tem ≥${MIN.themes} temas únicos e curtos`, () => {
        expect(g.themes.length).toBeGreaterThanOrEqual(MIN.themes);
        expect(dup(g.themes)).toEqual([]);
        for (const t of g.themes) expect(t.length).toBeLessThanOrEqual(40);
      });

      it(`tem ≥${MIN.twists} viradas únicas`, () => {
        expect(g.twists.length).toBeGreaterThanOrEqual(MIN.twists);
        expect(dup(g.twists)).toEqual([]);
        for (const t of g.twists) {
          expect(t.length).toBeGreaterThan(8);
          expect(t.length).toBeLessThanOrEqual(90);
        }
      });

      it(`tem ≥${MIN.prompts} provocações únicas`, () => {
        expect(g.prompts.length).toBeGreaterThanOrEqual(MIN.prompts);
        expect(dup(g.prompts)).toEqual([]);
        for (const p of g.prompts) expect(p.length).toBeLessThanOrEqual(100);
        expect(g.prompts.some((p) => p.includes("{slide}"))).toBe(true);
      });

      it(`tem ≥${MIN.stories} histórias completas`, () => {
        expect(g.stories.length).toBeGreaterThanOrEqual(MIN.stories);
        expect(new Set(g.stories.map((s) => s.id)).size).toBe(g.stories.length);
        for (const s of g.stories) {
          const where = `${g.id}/${s.id}`;
          expect(s.id, where).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
          expect(s.title.length, where).toBeGreaterThan(3);
          expect(s.theme.length, where).toBeGreaterThan(2);
          expect(s.twist.length, where).toBeGreaterThan(8);
          expect([5, 6], where).toContain(s.beats.length);
          expect(s.slides.length, where).toBe(s.beats.length);
          for (const [i, slide] of s.slides.entries()) {
            const w = `${where}#${i + 1}`;
            expect(slide.title.trim().length, w).toBeGreaterThan(0);
            expect(slide.title.length, w).toBeLessThanOrEqual(SLIDE_LIMITS.title);
            expect(slide.caption.length, w).toBeLessThanOrEqual(SLIDE_LIMITS.caption);
            expect(slide.emoji, w).toMatch(SINGLE_EMOJI);
          }
          // O primeiro slide é sobre o tema; o último não repete o título do primeiro.
          expect(s.slides[0]!.title, `${where} abertura`).not.toBe(s.slides[s.slides.length - 1]!.title);
        }
      });
    });
  }
});
