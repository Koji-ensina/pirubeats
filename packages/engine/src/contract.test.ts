/**
 * Testes das mudanças de contrato feitas na integração (orquestrador):
 * youtubeAltId no djPlay, answered/paused/endReason no estado público e
 * o matcher tolerante de @cronobeat/text como padrão do engine.
 */
import { describe, expect, it } from "vitest";
import type { Song } from "@cronobeat/shared";
import { makeDeck, Sim } from "./testkit.js";
import type { EngineEffect } from "./types.js";

const djPlays = (fx: EngineEffect[]) => fx.filter((e): e is Extract<EngineEffect, { type: "djPlay" }> => e.type === "djPlay");
const acks = (fx: EngineEffect[]) => fx.filter((e): e is Extract<EngineEffect, { type: "guessAck" }> => e.type === "guessAck");

function start(mode: "classic" | "together" | "beforeAfter", deck: Song[] = makeDeck(60), config: Record<string, unknown> = {}) {
  const sim = new Sim({ config: { mode, ...config } });
  sim.join("dj", "ana", "bia");
  sim.act({ type: "start", playerId: "dj", songs: deck });
  return sim;
}

/** Joga rodadas até a vez de `id` no modo clássico. */
function untilTurnOf(sim: Sim, id: string) {
  for (let i = 0; i < 20 && sim.state.round?.activePlayerId !== id; i++) {
    sim.expire();
    sim.act({ type: "next", playerId: "dj" });
  }
  expect(sim.state.round?.activePlayerId).toBe(id);
}

describe("contrato da integração", () => {
  it("djPlay leva youtubeAltId quando a música tem vídeo alternativo", () => {
    const deck = makeDeck(40, { youtubeEvery: 1 }).map((s) => ({ ...s, youtubeAltId: `alt-${s.id}` }));
    const sim = start("classic", deck);
    untilTurnOf(sim, "ana");
    const play = djPlays(sim.last).at(-1);
    expect(play?.command.source).toBe("youtube");
    expect(play?.command.youtubeAltId).toBe(sim.song.youtubeAltId);
  });

  it("Todos Juntos: answered lista quem já posicionou, sem revelar a posição", () => {
    const sim = start("together");
    expect(sim.pub.answered).toEqual([]);
    sim.act({ type: "place", playerId: "bia", slot: 0 });
    expect(sim.pub.answered).toEqual(["bia"]);
    expect(JSON.stringify(sim.pub)).not.toContain(sim.song.title);
  });

  it("Antes ou Depois: answered lista quem respondeu", () => {
    const sim = start("beforeAfter");
    sim.act({ type: "answerBeforeAfter", playerId: "ana", answer: "before" });
    expect(sim.pub.answered).toEqual(["ana"]);
  });

  it("paused aparece enquanto o DJ está fora e some quando volta", () => {
    const sim = start("classic");
    expect(sim.pub.paused).toBeUndefined();
    sim.act({ type: "disconnect", playerId: "dj" });
    expect(sim.pub.paused).toBe(true);
    sim.act({ type: "reconnect", playerId: "dj" });
    expect(sim.pub.paused).toBeUndefined();
  });

  it("endReason = deckExhausted quando o baralho acaba", () => {
    // 3 cartas iniciais + 2 rodadas; meta alta para não haver vencedor por cartas.
    const sim = start("classic", makeDeck(5, { youtubeEvery: 0 }), { targetCards: 10 });
    for (let i = 0; i < 10 && sim.state.phase !== "ended"; i++) {
      if (sim.state.phase === "reveal") sim.act({ type: "next", playerId: "dj" });
      else sim.expire();
    }
    expect(sim.pub.phase).toBe("ended");
    expect(sim.pub.endReason).toBe("deckExhausted");
  });

  it("palpite tolera erro de digitação; dupla não vale para título", () => {
    const deck: Song[] = makeDeck(40, { youtubeEvery: 0 }).map((s, i) => ({
      ...s,
      artist: "Legião Urbana",
      title: i % 2 === 0 ? "Pais e Filhos" : "Tempo Perdido",
    }));
    const sim = start("classic", deck);
    untilTurnOf(sim, "ana");
    const title = sim.song.title;
    sim.act({ type: "guess", playerId: "ana", artist: "legiao urbna", title: title === "Pais e Filhos" ? "pais e filho" : "tempo perdid" });
    expect(acks(sim.last)[0]?.accepted).toBe(true);

    untilTurnOf(sim, "bia");
    sim.act({ type: "guess", playerId: "bia", artist: "Legião Urbana", title: sim.song.title === "Pais e Filhos" ? "Pais" : "Tempo" });
    expect(acks(sim.last)[0]?.accepted).toBe(false);
  });
});
