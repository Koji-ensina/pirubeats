import { describe, expect, it } from "vitest";
import { RULES, type Song } from "@cronobeat/shared";
import { correctInsertIndex, createEngine, isSlotCorrect, validateConfig } from "./engine.js";
import { simpleMatchesAnswer } from "./answer.js";
import { makeDeck, Sim } from "./testkit.js";
import type { EngineEffect } from "./types.js";

const djPlays = (fx: EngineEffect[]) => fx.filter((e): e is Extract<EngineEffect, { type: "djPlay" }> => e.type === "djPlay");

function classic(opts: { players?: string[]; deck?: Song[]; config?: Record<string, unknown>; seed?: number } = {}) {
  const sim = new Sim({ seed: opts.seed, config: { mode: "classic", ...(opts.config ?? {}) } });
  sim.join(...(opts.players ?? ["dj", "ana", "bia"]));
  sim.act({ type: "start", playerId: "dj", songs: opts.deck ?? makeDeck(60) });
  return sim;
}

/** Joga rodadas clássicas até chegar a vez do jogador indicado. */
function playUntilTurnOf(sim: Sim, id: string) {
  for (let i = 0; i < 20 && sim.state.round?.activePlayerId !== id; i++) {
    sim.expire(); // tempo esgota -> reveal
    sim.act({ type: "next", playerId: sim.state.djId as string });
  }
  expect(sim.state.round?.activePlayerId).toBe(id);
}

describe("utilitários de posição", () => {
  it("aceita anos iguais lado a lado", () => {
    const tl = [
      { songId: "a", artist: "", title: "", year: 1980 },
      { songId: "b", artist: "", title: "", year: 1990 },
    ];
    expect(isSlotCorrect(tl, 0, 1980)).toBe(true);
    expect(isSlotCorrect(tl, 1, 1980)).toBe(true);
    expect(isSlotCorrect(tl, 2, 1980)).toBe(false);
    expect(isSlotCorrect(tl, 1, 1985)).toBe(true);
    expect(isSlotCorrect(tl, 2, 1990)).toBe(true);
    expect(isSlotCorrect(tl, 3, 1990)).toBe(false);
    expect(isSlotCorrect(tl, -1, 1970)).toBe(false);
    expect(isSlotCorrect(tl, 0.5, 1970)).toBe(false);
    expect(correctInsertIndex(tl, 1980)).toBe(1);
    expect(correctInsertIndex(tl, 1970)).toBe(0);
  });

  it("valida configuração", () => {
    const base = createEngine().createGame({ code: "X", seed: 1 }).config;
    expect(validateConfig({ targetCards: 5, mode: "together" }, base)).toMatchObject({ targetCards: 5, mode: "together" });
    expect(() => validateConfig({ targetCards: 0 }, base)).toThrow();
    expect(() => validateConfig({ startingTokens: 6 }, base)).toThrow();
    expect(() => validateConfig({ mode: "bingo" as never }, base)).toThrow();
    expect(() => validateConfig({ deckId: "../etc" }, base)).toThrow();
  });

  it("matchesAnswer provisório ignora acentos e caixa", () => {
    expect(simpleMatchesAnswer("  CAETANO veloso", "Caetano Veloso")).toBe(true);
    expect(simpleMatchesAnswer("Leaozinho", "O Leãozinho")).toBe(false);
    expect(simpleMatchesAnswer("o leaozinho!", "O Leãozinho")).toBe(true);
    expect(simpleMatchesAnswer("", "")).toBe(false);
  });
});

describe("lobby", () => {
  it("primeiro a entrar é o DJ; configure e start só pelo DJ", () => {
    const sim = new Sim();
    sim.join("dj", "ana");
    expect(sim.pub.players.find((p) => p.isDj)?.id).toBe("dj");
    sim.act({ type: "configure", playerId: "ana", config: { targetCards: 5 } });
    expect(sim.errors("ana")[0]).toMatchObject({ code: "not_dj" });
    sim.act({ type: "configure", playerId: "dj", config: { targetCards: 5 } });
    expect(sim.state.config.targetCards).toBe(5);
    sim.act({ type: "configure", playerId: "dj", config: { turnSeconds: 1 } });
    expect(sim.errors("dj")[0]).toMatchObject({ code: "bad_request" });
    sim.act({ type: "start", playerId: "ana", songs: makeDeck(10) });
    expect(sim.errors("ana")[0]).toMatchObject({ code: "not_dj" });
  });

  it("exige 2 jogadores e baralho suficiente", () => {
    const sim = new Sim();
    sim.join("dj");
    sim.act({ type: "start", playerId: "dj", songs: makeDeck(10) });
    expect(sim.errors("dj")[0]).toMatchObject({ code: "not_enough_players" });
    sim.join("ana");
    sim.act({ type: "start", playerId: "dj", songs: makeDeck(2) });
    expect(sim.errors("dj")[0]).toMatchObject({ code: "bad_request" });
    expect(sim.state.phase).toBe("lobby");
  });

  it("sala cheia em 12", () => {
    const sim = new Sim();
    sim.join(...Array.from({ length: RULES.maxPlayers }, (_, i) => `p${i}`));
    sim.act({ type: "join", playerId: "extra", nickname: "x", avatar: "" });
    expect(sim.errors("extra")[0]).toMatchObject({ code: "room_full" });
    expect(sim.state.players).toHaveLength(RULES.maxPlayers);
  });

  it("quem cai no lobby sai depois de 60 s; DJ passa adiante", () => {
    const sim = new Sim();
    sim.join("dj", "ana", "bia");
    sim.act({ type: "disconnect", playerId: "dj" });
    sim.advance(30_000);
    expect(sim.state.players).toHaveLength(3);
    sim.advance(30_000);
    expect(sim.state.players.map((p) => p.id)).toEqual(["ana", "bia"]);
    expect(sim.state.djId).toBe("ana");
  });

  it("saída voluntária no lobby remove na hora", () => {
    const sim = new Sim();
    sim.join("dj", "ana");
    sim.act({ type: "leave", playerId: "dj" });
    expect(sim.state.players.map((p) => p.id)).toEqual(["ana"]);
    expect(sim.state.djId).toBe("ana");
  });

  it("apelido vazio vira padrão e é limitado", () => {
    const sim = new Sim();
    sim.act({ type: "join", playerId: "x", nickname: "   ", avatar: "" });
    sim.act({ type: "join", playerId: "y", nickname: "y".repeat(100), avatar: "" });
    expect(sim.player("x").nickname).toBe("Jogador 1");
    expect(sim.player("y").nickname.length).toBe(24);
  });
});

describe("modo clássico", () => {
  it("start distribui 1 carta e fichas iniciais, DJ começa com prévia do Deezer", () => {
    const sim = classic();
    expect(sim.state.phase).toBe("turn");
    for (const p of sim.state.players) {
      expect(p.timeline).toHaveLength(1);
      expect(p.tokens).toBe(2);
    }
    expect(sim.state.round?.activePlayerId).toBe("dj");
    const play = djPlays(sim.last)[0];
    expect(play).toBeDefined();
    expect(play?.to).toBe("dj");
    expect(play?.command.source).toBe("deezer");
    expect(play?.command.nowPlaying).toBeUndefined();
    expect(play?.deezerId).toBe(sim.song.deezerId);
    expect(sim.pub.phaseEndsAt).toBe(sim.now + 30_000);
  });

  it("rodada de outro jogador usa YouTube e manda nowPlaying só ao DJ", () => {
    // Todas com YouTube: na vez dos outros a fonte é sempre YouTube.
    const sim = classic({ deck: makeDeck(40, { youtubeEvery: 1 }) });
    playUntilTurnOf(sim, "ana");
    expect(sim.state.round?.source).toBe("youtube");
    const play = djPlays(sim.last).at(-1);
    expect(play?.to).toBe("dj");
    expect(play?.command).toMatchObject({ source: "youtube", nowPlaying: { title: sim.song.title, artist: sim.song.artist } });
    expect(play?.command.youtubeId).toBe(sim.song.youtubeId);
  });

  it("música sem YouTube cai no Deezer mesmo na vez dos outros", () => {
    const sim = classic({ deck: makeDeck(40, { youtubeEvery: 0 }) });
    playUntilTurnOf(sim, "ana");
    expect(sim.state.round?.source).toBe("deezer");
    expect(djPlays(sim.last).at(-1)?.command.nowPlaying).toBeUndefined();
  });

  it("acertar a posição dá a carta; fase de desafio pública com pendingSlot", () => {
    const sim = classic();
    const slot = sim.correctSlot("dj");
    sim.act({ type: "place", playerId: "dj", slot });
    expect(sim.state.phase).toBe("challenge");
    expect(sim.pub.pendingSlot).toBe(slot);
    expect(sim.pub.phaseEndsAt).toBe(sim.now + 8_000);
    sim.expire();
    expect(sim.state.phase).toBe("reveal");
    expect(sim.player("dj").timeline).toHaveLength(2);
    expect(sim.pub.reveal?.results.find((r) => r.playerId === "dj")).toMatchObject({ correct: true, wonCard: true });
    // Linha do tempo continua em ordem.
    const years = sim.player("dj").timeline.map((c) => c.year);
    expect([...years].sort((a, b) => a - b)).toEqual(years);
  });

  it("só o jogador da vez posiciona; slot inválido é recusado", () => {
    const sim = classic();
    sim.act({ type: "place", playerId: "ana", slot: 0 });
    expect(sim.errors("ana")[0]).toMatchObject({ code: "not_your_turn" });
    sim.act({ type: "place", playerId: "dj", slot: 5 });
    expect(sim.errors("dj")[0]).toMatchObject({ code: "invalid_slot" });
    sim.act({ type: "place", playerId: "dj", slot: -1 });
    expect(sim.errors("dj")[0]).toMatchObject({ code: "invalid_slot" });
    sim.act({ type: "place", playerId: "dj", slot: 0.5 });
    expect(sim.errors("dj")[0]).toMatchObject({ code: "invalid_slot" });
    expect(sim.state.phase).toBe("turn");
  });

  it("desafiante rouba a carta quando o jogador da vez erra", () => {
    const sim = classic();
    const wrong = sim.wrongSlot("dj") as number;
    const right = sim.correctSlot("dj");
    sim.act({ type: "place", playerId: "dj", slot: wrong });
    sim.act({ type: "challenge", playerId: "ana", slot: right });
    expect(sim.player("ana").tokens).toBe(1); // gasta na hora
    const anaBefore = sim.player("ana").timeline.length - 1;
    // Linha do DJ tem 1 carta: com os 2 slots tomados a fase acaba na hora.
    expect(sim.state.phase).toBe("reveal");
    expect(sim.player("dj").timeline).toHaveLength(1);
    expect(sim.player("ana").timeline).toHaveLength(anaBefore + 1);
    const years = sim.player("ana").timeline.map((c) => c.year);
    expect([...years].sort((a, b) => a - b)).toEqual(years);
    expect(sim.pub.challenges).toEqual([{ playerId: "ana", slot: right }]);
    expect(sim.pub.reveal?.results.find((r) => r.playerId === "ana")).toMatchObject({
      correct: true,
      wonCard: true,
      spentTokens: 1,
    });
  });

  it("desafio: slot repetido, do próprio jogador, fichas insuficientes e um por jogador", () => {
    const sim = classic({ players: ["dj", "ana", "bia", "caio"] });
    sim.player("caio").tokens = 0; // ajuste direto do estado para o teste
    sim.act({ type: "place", playerId: "dj", slot: 0 });
    sim.act({ type: "challenge", playerId: "dj", slot: 1 });
    expect(sim.errors("dj")[0]).toMatchObject({ code: "not_your_turn" });
    sim.act({ type: "challenge", playerId: "ana", slot: 0 });
    expect(sim.errors("ana")[0]).toMatchObject({ code: "invalid_slot" });
    sim.act({ type: "challenge", playerId: "caio", slot: 1 });
    expect(sim.errors("caio")[0]).toMatchObject({ code: "not_enough_tokens" });
    sim.act({ type: "challenge", playerId: "ana", slot: 1 });
    expect(sim.last).toEqual([]);
    // Linha do DJ tem 1 carta: slots 0 e 1 ocupados -> fase termina sozinha.
    expect(sim.state.phase).toBe("reveal");
  });

  it("fase de desafio termina quando todos que podem já desafiaram", () => {
    const sim = classic({ players: ["dj", "ana", "bia"], deck: makeDeck(60, { youtubeEvery: 0 }) });
    // Dá mais cartas ao DJ para haver slots livres.
    sim.state.players[0]!.timeline = [
      { songId: "x1", artist: "", title: "", year: 1900 },
      { songId: "x2", artist: "", title: "", year: 1901 },
      { songId: "x3", artist: "", title: "", year: 2100 },
    ];
    sim.act({ type: "place", playerId: "dj", slot: 0 });
    sim.act({ type: "challenge", playerId: "ana", slot: 1 });
    expect(sim.state.phase).toBe("challenge");
    expect(sim.pub.challenges).toEqual([{ playerId: "ana" }]); // slot escondido até a revelação
    sim.act({ type: "challenge", playerId: "ana", slot: 3 });
    expect(sim.errors("ana")[0]).toMatchObject({ code: "already_acted" });
    sim.act({ type: "challenge", playerId: "bia", slot: 2 });
    expect(sim.state.phase).toBe("reveal");
    // slot 2 (entre 1901 e 2100) é o certo: bia rouba.
    expect(sim.pub.reveal?.results.find((r) => r.playerId === "bia")).toMatchObject({ wonCard: true });
  });

  it("sem ninguém que possa desafiar, vai direto à revelação", () => {
    const sim = classic({ players: ["dj", "ana"] });
    sim.player("ana").tokens = 0;
    sim.act({ type: "place", playerId: "dj", slot: sim.correctSlot("dj") });
    expect(sim.state.phase).toBe("reveal");
  });

  it("anos iguais: ambos os lados são aceitos", () => {
    const deck = makeDeck(30, { yearOf: () => 1980, youtubeEvery: 0 });
    for (const slot of [0, 1]) {
      const sim = classic({ deck, players: ["dj", "ana"] });
      sim.player("ana").tokens = 0;
      sim.act({ type: "place", playerId: "dj", slot });
      expect(sim.pub.reveal?.results[0]).toMatchObject({ correct: true, wonCard: true });
    }
  });

  it("tempo esgotado sem place conta como erro, sem fase de desafio", () => {
    const sim = classic();
    const before = sim.player("dj").timeline.length;
    sim.advance(29_999);
    expect(sim.state.phase).toBe("turn");
    sim.advance(1);
    expect(sim.state.phase).toBe("reveal");
    expect(sim.player("dj").timeline).toHaveLength(before);
    expect(sim.pub.reveal?.results).toEqual([
      { playerId: "dj", correct: false, wonCard: false, earnedToken: false, spentTokens: 0 },
    ]);
  });

  it("skip custa 1 ficha, troca a música e reinicia o tempo", () => {
    const sim = classic();
    const first = sim.song.id;
    sim.advance(10_000);
    sim.act({ type: "skip", playerId: "dj" });
    expect(sim.player("dj").tokens).toBe(1);
    expect(sim.song.id).not.toBe(first);
    expect(sim.pub.phaseEndsAt).toBe(sim.now + 30_000);
    const play = djPlays(sim.last)[0];
    expect(play?.command.round).toBe(1);
    sim.act({ type: "skip", playerId: "dj" });
    sim.act({ type: "skip", playerId: "dj" });
    expect(sim.errors("dj")[0]).toMatchObject({ code: "not_enough_tokens" });
    sim.act({ type: "skip", playerId: "ana" });
    expect(sim.errors("ana")[0]).toMatchObject({ code: "not_your_turn" });
  });

  it("buy custa 3 fichas e coloca a carta na posição certa", () => {
    const sim = classic();
    sim.act({ type: "buy", playerId: "dj" });
    expect(sim.errors("dj")[0]).toMatchObject({ code: "not_enough_tokens" });
    sim.player("dj").tokens = 3;
    sim.act({ type: "buy", playerId: "dj" });
    expect(sim.state.phase).toBe("reveal");
    expect(sim.player("dj").tokens).toBe(0);
    expect(sim.player("dj").timeline).toHaveLength(2);
    expect(sim.pub.reveal?.results[0]).toMatchObject({ wonCard: true, spentTokens: 3 });
  });

  it("palpite certo dá ficha na revelação; só um palpite; teto de 5", () => {
    const sim = classic();
    sim.act({ type: "guess", playerId: "ana", artist: "x", title: "y" });
    expect(sim.errors("ana")[0]).toMatchObject({ code: "not_your_turn" });
    sim.act({ type: "guess", playerId: "dj", artist: sim.song.artist.toUpperCase(), title: sim.song.title });
    expect(sim.last).toEqual([{ type: "guessAck", to: "dj", accepted: true }]);
    sim.act({ type: "guess", playerId: "dj", artist: "a", title: "b" });
    expect(sim.errors("dj")[0]).toMatchObject({ code: "already_acted" });
    expect(sim.player("dj").tokens).toBe(2); // ficha só na revelação
    sim.expire();
    expect(sim.player("dj").tokens).toBe(3);
    expect(sim.pub.reveal?.results[0]).toMatchObject({ earnedToken: true });

    sim.act({ type: "next", playerId: "dj" });
    // vez da ana: palpite só com artista não vale
    sim.act({ type: "guess", playerId: "ana", artist: sim.song.artist });
    expect(sim.last).toEqual([{ type: "guessAck", to: "ana", accepted: false }]);

    // teto
    sim.expire();
    sim.act({ type: "next", playerId: "dj" });
    sim.player("bia").tokens = RULES.maxTokens;
    sim.act({ type: "guess", playerId: "bia", artist: sim.song.artist, title: sim.song.title });
    sim.expire();
    expect(sim.player("bia").tokens).toBe(RULES.maxTokens);
    expect(sim.pub.reveal?.results[0]).toMatchObject({ earnedToken: false });
  });

  it("DJ bloqueado nas rodadas de YouTube: não desafia nem palpita", () => {
    const sim = classic({ deck: makeDeck(40, { youtubeEvery: 1 }) });
    playUntilTurnOf(sim, "ana");
    expect(sim.state.round?.source).toBe("youtube");
    sim.act({ type: "place", playerId: "ana", slot: 0 });
    sim.act({ type: "challenge", playerId: "dj", slot: 1 });
    expect(sim.errors("dj")[0]).toMatchObject({ code: "dj_blocked" });
    // bia pode; com ela feita, a fase acaba (DJ não conta como elegível)
    sim.act({ type: "challenge", playerId: "bia", slot: 1 });
    expect(sim.state.phase).toBe("reveal");
  });

  it("vez do DJ sorteia só músicas com prévia", () => {
    const deck = makeDeck(40, { youtubeEvery: 1 }).map((s, i) => ({ ...s, hasPreview: i % 3 === 0 }));
    const sim = classic({ deck });
    for (let r = 0; r < 9; r++) {
      if (sim.state.round?.activePlayerId === "dj") {
        expect(sim.song.hasPreview).toBe(true);
        expect(sim.state.round.source).toBe("deezer");
      }
      sim.expire();
      sim.act({ type: "next", playerId: "dj" });
    }
  });

  it("a vez gira e pula quem está desconectado", () => {
    const sim = classic({ players: ["dj", "ana", "bia"] });
    sim.act({ type: "disconnect", playerId: "ana" });
    sim.expire();
    sim.act({ type: "next", playerId: "dj" });
    expect(sim.state.round?.activePlayerId).toBe("bia");
    sim.expire();
    sim.act({ type: "next", playerId: "dj" });
    expect(sim.state.round?.activePlayerId).toBe("dj");
  });

  it("jogador da vez que cai e não volta tem a vez pulada sem revelação", () => {
    const sim = classic();
    sim.expire();
    sim.act({ type: "next", playerId: "dj" });
    expect(sim.state.round?.activePlayerId).toBe("ana");
    const round = sim.state.roundNumber;
    sim.act({ type: "disconnect", playerId: "ana" });
    sim.expire();
    expect(sim.state.phase).toBe("turn");
    expect(sim.state.roundNumber).toBe(round + 1);
    expect(sim.state.round?.activePlayerId).toBe("bia");
    expect(sim.player("ana").tokens).toBe(2);
  });

  it("reconexão mantém fichas e linha do tempo", () => {
    const sim = classic();
    sim.player("ana").tokens = 4;
    const tl = structuredClone(sim.player("ana").timeline);
    sim.act({ type: "disconnect", playerId: "ana" });
    expect(sim.pub.players.find((p) => p.id === "ana")?.connected).toBe(false);
    sim.advance(5_000);
    sim.act({ type: "reconnect", playerId: "ana" });
    expect(sim.player("ana")).toMatchObject({ connected: true, tokens: 4, timeline: tl });
  });

  it("DJ desconectado pausa o cronômetro; ao voltar retoma e recebe o djPlay de novo", () => {
    const sim = classic();
    sim.advance(10_000);
    sim.act({ type: "disconnect", playerId: "dj" });
    expect(sim.pub.phaseEndsAt).toBeUndefined();
    sim.advance(50_000);
    expect(sim.state.phase).toBe("turn");
    sim.act({ type: "reconnect", playerId: "dj" });
    expect(sim.pub.phaseEndsAt).toBe(sim.now + 20_000);
    expect(djPlays(sim.last)).toHaveLength(1);
    expect(djPlays(sim.last)[0]?.playSeq).toBe(sim.state.round?.playSeq);
  });

  it("DJ fora por 60 s: o próximo conectado vira DJ e recebe o som", () => {
    const sim = classic({ deck: makeDeck(40, { youtubeEvery: 1 }) });
    playUntilTurnOf(sim, "ana");
    sim.act({ type: "disconnect", playerId: "dj" });
    sim.advance(59_999);
    expect(sim.state.djId).toBe("dj");
    sim.advance(1);
    expect(sim.state.djId).toBe("ana");
    // ana é a jogadora da vez e a música era do YouTube: troca por uma com prévia.
    expect(sim.state.round?.source).toBe("deezer");
    expect(sim.state.round?.activePlayerId).toBe("ana");
    const play = djPlays(sim.last)[0];
    expect(play?.to).toBe("ana");
    expect(play?.command.nowPlaying).toBeUndefined();
    expect(sim.pub.phaseEndsAt).toBe(sim.now + 30_000);
    expect(sim.pub.players.find((p) => p.isDj)?.id).toBe("ana");
  });

  it("DJ fora sem ninguém para assumir: estado fica parado (tick não gera mudanças)", () => {
    const sim = classic({ players: ["dj", "ana"] });
    sim.act({ type: "disconnect", playerId: "ana" });
    sim.act({ type: "disconnect", playerId: "dj" });
    sim.advance(120_000);
    const frozen = sim.state;
    sim.advance(1_000);
    expect(sim.state).toBe(frozen);
    sim.act({ type: "reconnect", playerId: "ana" });
    sim.advance(250);
    expect(sim.state.djId).toBe("ana");
  });

  it("troca de DJ quando o novo DJ não é o da vez mantém a música", () => {
    const sim = classic({ players: ["dj", "ana", "bia"], deck: makeDeck(40, { youtubeEvery: 1 }) });
    playUntilTurnOf(sim, "bia");
    const songId = sim.song.id;
    sim.act({ type: "disconnect", playerId: "dj" });
    sim.advance(60_000);
    expect(sim.state.djId).toBe("ana");
    expect(sim.song.id).toBe(songId);
    const play = djPlays(sim.last)[0];
    expect(play?.to).toBe("ana");
    expect(play?.command.nowPlaying?.title).toBe(sim.song.title);
    // e agora ana está bloqueada nesta rodada: ninguém pode desafiar, vai direto à revelação
    expect(sim.state.round?.titleSeenBy).toContain("ana");
    sim.act({ type: "guess", playerId: "bia", artist: "a", title: "b" });
    sim.act({ type: "place", playerId: "bia", slot: 0 });
    expect(sim.state.phase).toBe("reveal");
  });

  it("skipBroken: só DJ, sem custo, reinicia o tempo", () => {
    const sim = classic();
    const before = sim.song.id;
    sim.act({ type: "skipBroken", playerId: "ana", reason: "x" });
    expect(sim.errors("ana")[0]).toMatchObject({ code: "not_dj" });
    sim.advance(20_000);
    sim.act({ type: "skipBroken", playerId: "dj", reason: "video_blocked" });
    expect(sim.song.id).not.toBe(before);
    expect(sim.player("dj").tokens).toBe(2);
    expect(sim.pub.phaseEndsAt).toBe(sim.now + 30_000);
  });

  it("mediaUnavailable troca a música só se o playSeq bater", () => {
    const sim = classic();
    const seq = sim.state.round?.playSeq as number;
    const song = sim.song.id;
    const same = sim.state;
    sim.act({ type: "mediaUnavailable", playSeq: seq - 1 });
    expect(sim.state).toBe(same);
    sim.act({ type: "mediaUnavailable", playSeq: seq });
    expect(sim.song.id).not.toBe(song);
    expect(djPlays(sim.last)).toHaveLength(1);
  });

  it("next só pelo DJ e só na revelação; revelação também acaba sozinha", () => {
    const sim = classic();
    sim.act({ type: "next", playerId: "dj" });
    expect(sim.errors("dj")[0]).toMatchObject({ code: "wrong_phase" });
    sim.expire();
    sim.act({ type: "next", playerId: "ana" });
    expect(sim.errors("ana")[0]).toMatchObject({ code: "not_dj" });
    expect(sim.pub.phaseEndsAt).toBe(sim.now + RULES.revealSeconds * 1000);
    const fx = sim.expire();
    expect(fx.some((e) => e.type === "djStop")).toBe(true);
    expect(sim.state.phase).toBe("turn");
    expect(sim.state.roundNumber).toBe(2);
  });

  it("partida inteira até a meta, sempre acertando", () => {
    const sim = classic({ config: { targetCards: 4 } });
    let guard = 0;
    while (sim.state.phase !== "ended" && guard++ < 100) {
      const active = sim.state.round?.activePlayerId as string;
      sim.act({ type: "place", playerId: active, slot: sim.correctSlot(active) });
      if (sim.state.phase === "challenge") sim.expire();
      expect(sim.state.phase).toBe("reveal");
      sim.act({ type: "next", playerId: "dj" });
    }
    expect(sim.state.phase).toBe("ended");
    expect(sim.state.endReason).toBe("target");
    // dj chega primeiro (é o primeiro da ordem)
    expect(sim.pub.winnerId).toBe("dj");
    expect(sim.player("dj").timeline).toHaveLength(4);
    expect(djPlays(sim.last)).toHaveLength(0);
    expect(sim.last.some((e) => e.type === "djStop")).toBe(true);
  });

  it("partida inteira com jogadas aleatórias termina e é determinística pela semente", () => {
    const run = (seed: number) => {
      const sim = classic({ seed, config: { targetCards: 5 }, players: ["dj", "ana", "bia", "caio"] });
      let rnd = seed;
      const pick = (n: number) => {
        rnd = (rnd * 1103515245 + 12345) % 2147483648;
        return rnd % n;
      };
      let guard = 0;
      while (sim.state.phase !== "ended" && guard++ < 500) {
        const s = sim.state;
        if (s.phase === "turn") {
          const active = s.round?.activePlayerId as string;
          const choice = pick(10);
          if (choice === 0 && sim.player(active).tokens >= 1) sim.act({ type: "skip", playerId: active });
          else if (choice === 1 && sim.player(active).tokens >= 3) sim.act({ type: "buy", playerId: active });
          else if (choice === 2) sim.expire();
          else sim.act({ type: "place", playerId: active, slot: pick(sim.player(active).timeline.length + 1) });
        } else if (s.phase === "challenge") {
          const active = s.round?.activePlayerId as string;
          for (const p of s.players) {
            if (p.id !== active && sim.state.phase === "challenge" && pick(2) === 0) {
              sim.act({ type: "challenge", playerId: p.id, slot: pick(sim.player(active).timeline.length + 1) });
            }
          }
          if (sim.state.phase === "challenge") sim.expire();
        } else if (s.phase === "reveal") {
          sim.act({ type: "next", playerId: "dj" });
        }
        // invariantes
        for (const p of sim.state.players) {
          expect(p.tokens).toBeGreaterThanOrEqual(0);
          expect(p.tokens).toBeLessThanOrEqual(RULES.maxTokens);
          const years = p.timeline.map((c) => c.year);
          expect([...years].sort((a, b) => a - b)).toEqual(years);
        }
      }
      expect(sim.state.phase).toBe("ended");
      return sim.state;
    };
    const a = run(7);
    const b = run(7);
    expect(a).toEqual(b);
    run(123);
    run(999);
  });

  it("baralho esgotado termina a partida: mais cartas, depois mais fichas", () => {
    const sim = classic({ deck: makeDeck(5, { youtubeEvery: 0 }), players: ["dj", "ana"] });
    // 2 iniciais + 3 restantes
    sim.player("ana").tokens = 0;
    sim.act({ type: "place", playerId: "dj", slot: sim.correctSlot("dj") }); // dj 2 cartas
    sim.act({ type: "next", playerId: "dj" });
    sim.expire(); // ana erra por tempo
    sim.act({ type: "next", playerId: "dj" });
    sim.expire(); // dj erra
    sim.act({ type: "next", playerId: "dj" });
    expect(sim.state.phase).toBe("ended");
    expect(sim.state.endReason).toBe("deckExhausted");
    expect(sim.pub.winnerId).toBe("dj");
  });

  it("empate no baralho esgotado: fichas, depois ordem de turnos", () => {
    const sim = classic({ deck: makeDeck(3, { youtubeEvery: 0 }), players: ["dj", "ana"] });
    sim.player("ana").tokens = 0;
    sim.player("dj").tokens = 0;
    sim.expire();
    sim.act({ type: "next", playerId: "dj" });
    expect(sim.state.phase).toBe("ended");
    expect(sim.pub.winnerId).toBe("dj");

    const sim2 = classic({ deck: makeDeck(3, { youtubeEvery: 0 }), players: ["dj", "ana"] });
    sim2.player("ana").tokens = 2;
    sim2.player("dj").tokens = 1;
    sim2.expire();
    sim2.act({ type: "next", playerId: "dj" });
    expect(sim2.pub.winnerId).toBe("ana");
  });

  it("rematch volta ao lobby com os mesmos jogadores", () => {
    const sim = classic({ config: { targetCards: 2 } });
    sim.act({ type: "place", playerId: "dj", slot: sim.correctSlot("dj") });
    sim.expire();
    sim.act({ type: "next", playerId: "dj" });
    expect(sim.state.phase).toBe("ended");
    sim.act({ type: "rematch", playerId: "ana" });
    expect(sim.errors("ana")[0]).toMatchObject({ code: "not_dj" });
    sim.act({ type: "rematch", playerId: "dj" });
    expect(sim.state.phase).toBe("lobby");
    expect(sim.pub.winnerId).toBeUndefined();
    expect(sim.state.players.every((p) => p.timeline.length === 0 && p.tokens === 0)).toBe(true);
    sim.act({ type: "start", playerId: "dj", songs: makeDeck(30) });
    expect(sim.state.phase).toBe("turn");
    expect(sim.state.roundNumber).toBe(1);
  });

  it("entrada no meio da partida recebe carta e fichas e entra na ordem", () => {
    const sim = classic({ players: ["dj", "ana"] });
    sim.join("novo");
    expect(sim.player("novo").timeline).toHaveLength(1);
    expect(sim.player("novo").tokens).toBe(2);
    expect(sim.state.turnOrder).toEqual(["dj", "ana", "novo"]);
  });

  it("reportYear só para cartas reveladas e não muda o estado", () => {
    const sim = classic();
    const before = sim.state;
    sim.act({ type: "reportYear", playerId: "ana", songId: sim.song.id });
    expect(sim.errors("ana")[0]).toMatchObject({ code: "bad_request" });
    sim.expire();
    const mid = sim.state;
    sim.act({ type: "reportYear", playerId: "ana", songId: sim.song.id, note: "é de 1999" });
    expect(sim.state).toBe(mid);
    expect(sim.last[0]).toMatchObject({ type: "yearReport", songId: sim.song.id, note: "é de 1999" });
    expect(before).not.toBe(mid);
  });
});

describe("modo Todos Juntos", () => {
  function together(players = ["dj", "ana", "bia"], deck = makeDeck(60)) {
    const sim = new Sim({ config: { mode: "together", targetCards: 4 } });
    sim.join(...players);
    sim.act({ type: "start", playerId: "dj", songs: deck });
    return sim;
  }

  it("sempre Deezer, todos posicionam, primeiro a acertar ganha ficha extra", () => {
    const sim = together();
    expect(sim.state.round?.source).toBe("deezer");
    expect(sim.pub.activePlayerId).toBeUndefined();
    const bia = sim.correctSlot("bia");
    const ana = sim.correctSlot("ana");
    sim.act({ type: "place", playerId: "bia", slot: bia });
    sim.act({ type: "place", playerId: "bia", slot: bia });
    expect(sim.errors("bia")[0]).toMatchObject({ code: "already_acted" });
    sim.act({ type: "place", playerId: "ana", slot: ana });
    expect(sim.state.phase).toBe("turn");
    sim.act({ type: "place", playerId: "dj", slot: sim.wrongSlot("dj") as number });
    expect(sim.state.phase).toBe("reveal");
    expect(sim.player("bia").tokens).toBe(3);
    expect(sim.player("ana").tokens).toBe(2);
    expect(sim.player("bia").timeline).toHaveLength(2);
    expect(sim.player("ana").timeline).toHaveLength(2);
    expect(sim.player("dj").timeline).toHaveLength(1);
    const res = sim.pub.reveal?.results ?? [];
    expect(res.find((r) => r.playerId === "bia")).toMatchObject({ correct: true, wonCard: true, earnedToken: true });
    expect(res.find((r) => r.playerId === "dj")).toMatchObject({ correct: false, wonCard: false });
  });

  it("sem skip, buy nem desafio; todos podem palpitar (DJ inclusive)", () => {
    const sim = together();
    sim.act({ type: "skip", playerId: "dj" });
    expect(sim.errors("dj")[0]).toMatchObject({ code: "wrong_phase" });
    sim.act({ type: "buy", playerId: "dj" });
    expect(sim.errors("dj")[0]).toMatchObject({ code: "wrong_phase" });
    sim.act({ type: "challenge", playerId: "ana", slot: 0 });
    expect(sim.errors("ana")[0]).toMatchObject({ code: "wrong_phase" });
    sim.act({ type: "guess", playerId: "dj", artist: sim.song.artist, title: sim.song.title });
    expect(sim.last[0]).toMatchObject({ type: "guessAck", accepted: true });
    sim.act({ type: "guess", playerId: "ana", artist: sim.song.artist, title: sim.song.title });
    expect(sim.last[0]).toMatchObject({ type: "guessAck", accepted: true });
    sim.expire();
    expect(sim.player("dj").tokens).toBe(3);
    expect(sim.player("ana").tokens).toBe(3);
  });

  it("tempo esgotado revela; quem não posicionou erra", () => {
    const sim = together();
    sim.act({ type: "place", playerId: "ana", slot: sim.correctSlot("ana") });
    sim.expire();
    expect(sim.state.phase).toBe("reveal");
    expect(sim.pub.reveal?.results.find((r) => r.playerId === "bia")).toMatchObject({ correct: false });
  });

  it("desconectado não segura a rodada", () => {
    const sim = together();
    sim.act({ type: "disconnect", playerId: "bia" });
    sim.act({ type: "place", playerId: "ana", slot: 0 });
    sim.act({ type: "place", playerId: "dj", slot: 0 });
    expect(sim.state.phase).toBe("reveal");
  });

  it("até o fim, com desempate por fichas quando vários chegam juntos", () => {
    const sim = together(["dj", "ana", "bia"]);
    let guard = 0;
    while (sim.state.phase !== "ended" && guard++ < 50) {
      // ana palpita certo sempre (ganha fichas); todos acertam a posição; bia posiciona primeiro.
      sim.act({ type: "guess", playerId: "ana", artist: sim.song.artist, title: sim.song.title });
      sim.act({ type: "place", playerId: "bia", slot: sim.correctSlot("bia") });
      sim.act({ type: "place", playerId: "ana", slot: sim.correctSlot("ana") });
      sim.act({ type: "place", playerId: "dj", slot: sim.correctSlot("dj") });
      expect(sim.state.phase).toBe("reveal");
      sim.act({ type: "next", playerId: "dj" });
    }
    expect(sim.state.phase).toBe("ended");
    // Todos com 4 cartas: ana e bia com 5 fichas (teto); ana vem antes na ordem.
    expect(sim.state.players.every((p) => p.timeline.length === 4)).toBe(true);
    expect(sim.player("ana").tokens).toBe(5);
    expect(sim.player("bia").tokens).toBe(5);
    expect(sim.player("dj").tokens).toBe(2);
    expect(sim.pub.winnerId).toBe("ana");
  });

  it("filtra o baralho: só músicas com prévia", () => {
    const deck = makeDeck(30).map((s, i) => ({ ...s, hasPreview: i >= 10 }));
    const sim = together(["dj", "ana"], deck);
    for (let i = 0; i < 5; i++) {
      expect(sim.song.hasPreview).toBe(true);
      sim.expire();
      sim.act({ type: "next", playerId: "dj" });
    }
  });
});

describe("modo Antes ou Depois", () => {
  function beforeAfter(players = ["dj", "ana", "bia"], deck = makeDeck(60, { startYear: 1940 })) {
    const sim = new Sim({ config: { mode: "beforeAfter", targetCards: 4 } });
    sim.join(...players);
    sim.act({ type: "start", playerId: "dj", songs: deck });
    return sim;
  }

  it("ano de referência: diferente, a até 15 anos, entre 1950 e o ano atual", () => {
    const sim = beforeAfter();
    for (let i = 0; i < 40 && sim.state.phase !== "ended"; i++) {
      const ref = sim.pub.referenceYear as number;
      expect(ref).not.toBe(sim.song.year);
      expect(Math.abs(ref - sim.song.year)).toBeLessThanOrEqual(15);
      expect(ref).toBeGreaterThanOrEqual(1950);
      expect(ref).toBeLessThanOrEqual(2026);
      sim.expire();
      sim.act({ type: "next", playerId: "dj" });
    }
  });

  it("quem acerta fica com a carta; resposta única; place não vale", () => {
    const sim = beforeAfter();
    const right = sim.song.year < (sim.pub.referenceYear as number) ? "before" : "after";
    const wrong = right === "before" ? "after" : "before";
    sim.act({ type: "place", playerId: "ana", slot: 0 });
    expect(sim.errors("ana")[0]).toMatchObject({ code: "wrong_phase" });
    sim.act({ type: "answerBeforeAfter", playerId: "ana", answer: right });
    sim.act({ type: "answerBeforeAfter", playerId: "ana", answer: wrong });
    expect(sim.errors("ana")[0]).toMatchObject({ code: "already_acted" });
    sim.act({ type: "answerBeforeAfter", playerId: "bia", answer: wrong });
    sim.act({ type: "answerBeforeAfter", playerId: "dj", answer: "sideways" as never });
    expect(sim.errors("dj")[0]).toMatchObject({ code: "bad_request" });
    sim.act({ type: "answerBeforeAfter", playerId: "dj", answer: right });
    expect(sim.state.phase).toBe("reveal");
    expect(sim.player("ana").timeline).toHaveLength(2);
    expect(sim.player("bia").timeline).toHaveLength(1);
    expect(sim.player("dj").timeline).toHaveLength(2);
    expect(sim.player("ana").tokens).toBe(2); // sem ficha por posição
  });

  it("até o fim", () => {
    const sim = beforeAfter(["dj", "ana"]);
    let guard = 0;
    while (sim.state.phase !== "ended" && guard++ < 50) {
      const right = sim.song.year < (sim.pub.referenceYear as number) ? "before" : "after";
      sim.act({ type: "answerBeforeAfter", playerId: "ana", answer: right });
      sim.expire();
      sim.act({ type: "next", playerId: "dj" });
    }
    expect(sim.state.phase).toBe("ended");
    expect(sim.pub.winnerId).toBe("ana");
    expect(sim.player("ana").timeline).toHaveLength(4);
  });
});

describe("informação escondida", () => {
  /** Procura artista, título e ano da carta em jogo no estado público serializado. */
  function assertNoLeak(sim: Sim, label: string) {
    const round = sim.state.round;
    if (!round || sim.state.phase === "reveal" || sim.state.phase === "ended") return;
    const json = JSON.stringify(sim.pub);
    const song = round.song;
    expect(json, `${label}: título`).not.toContain(song.title);
    expect(json, `${label}: artista`).not.toContain(song.artist);
    expect(json, `${label}: id`).not.toContain(`"${song.id}"`);
    expect(new RegExp(`\\b${song.year}\\b`).test(json), `${label}: ano ${song.year} em ${json}`).toBe(false);
  }

  for (const mode of ["classic", "together", "beforeAfter"] as const) {
    it(`estado público não vaza a carta em jogo (${mode})`, () => {
      // Anos únicos e longe de qualquer outro número do estado; relógio em 0 para não haver timestamps parecidos com anos.
      const deck = makeDeck(80, { startYear: 1940, youtubeEvery: 2 });
      const sim = new Sim({ now: 0, seed: 5, config: { mode, targetCards: 4 } });
      sim.join("dj", "ana", "bia");
      assertNoLeak(sim, "lobby");
      sim.act({ type: "start", playerId: "dj", songs: deck });
      let guard = 0;
      const phasesSeen = new Set<string>();
      while (sim.state.phase !== "ended" && guard++ < 200) {
        phasesSeen.add(sim.state.phase);
        assertNoLeak(sim, `${sim.state.phase} r${sim.state.roundNumber}`);
        const s = sim.state;
        if (s.phase === "turn") {
          if (mode === "classic") {
            const active = s.round?.activePlayerId as string;
            sim.act({ type: "guess", playerId: active, artist: "nada", title: "nada" });
            assertNoLeak(sim, "após palpite");
            if (guard % 5 === 0 && sim.player(active).tokens > 0) sim.act({ type: "skip", playerId: active });
            else sim.act({ type: "place", playerId: active, slot: guard % 2 === 0 ? sim.correctSlot(active) : 0 });
          } else if (mode === "together") {
            for (const p of s.players) {
              if (sim.state.phase === "turn") sim.act({ type: "place", playerId: p.id, slot: sim.correctSlot(p.id) });
              assertNoLeak(sim, "após place");
            }
          } else {
            sim.act({ type: "answerBeforeAfter", playerId: "ana", answer: "before" });
            assertNoLeak(sim, "após resposta");
            sim.expire();
          }
        } else if (s.phase === "challenge") {
          const active = s.round?.activePlayerId as string;
          const other = s.players.find((p) => p.id !== active && p.tokens > 0 && !s.round?.titleSeenBy.includes(p.id));
          if (other) {
            const used = [s.round?.pendingSlot as number];
            const slot = [...Array(sim.player(active).timeline.length + 1).keys()].find((x) => !used.includes(x));
            if (slot !== undefined) sim.act({ type: "challenge", playerId: other.id, slot });
          }
          assertNoLeak(sim, "após desafio");
          if (sim.state.phase === "challenge") sim.expire();
        } else if (s.phase === "reveal") {
          // Na revelação o título aparece.
          const json = JSON.stringify(sim.pub);
          expect(json).toContain(s.round?.song.title);
          sim.act({ type: "next", playerId: s.djId as string });
        }
      }
      expect(sim.state.phase).toBe("ended");
      expect(phasesSeen.has("turn")).toBe(true);
      expect(phasesSeen.has("reveal")).toBe(true);
      if (mode === "classic") expect(phasesSeen.has("challenge")).toBe(true);
    });
  }

  it("DJ desconectado e trocado também não vaza", () => {
    const sim = new Sim({ now: 0, config: { mode: "classic" } });
    sim.join("dj", "ana", "bia");
    sim.act({ type: "start", playerId: "dj", songs: makeDeck(40, { startYear: 1940, youtubeEvery: 1 }) });
    sim.act({ type: "disconnect", playerId: "dj" });
    assertNoLeak(sim, "pausado");
    sim.advance(60_000);
    assertNoLeak(sim, "trocado");
  });

  it("djPlay é o único efeito com dados da música e só vai ao DJ", () => {
    const sim = new Sim({ config: { mode: "classic" } });
    sim.join("dj", "ana", "bia");
    sim.act({ type: "start", playerId: "dj", songs: makeDeck(40, { youtubeEvery: 1 }) });
    for (let i = 0; i < 6; i++) {
      sim.expire();
      sim.act({ type: "next", playerId: "dj" });
    }
    for (const e of sim.effects) {
      if (e.type === "djPlay" || e.type === "djStop") expect(e.to).toBe("dj");
      if (e.type === "djPlay" && e.command.nowPlaying) expect(e.command.source).toBe("youtube");
    }
  });
});

describe("passar o DJ no lobby", () => {
  it("o DJ passa o posto para outro jogador conectado", () => {
    const sim = new Sim({ config: { mode: "classic" } });
    sim.join("dj", "ana", "bia");
    sim.act({ type: "passDj", playerId: "dj", to: "ana" });
    expect(sim.state.djId).toBe("ana");
  });

  it("recusa quem não é DJ, a si mesmo e jogador desconhecido", () => {
    const sim = new Sim({ config: { mode: "classic" } });
    sim.join("dj", "ana", "bia");
    sim.act({ type: "passDj", playerId: "ana", to: "bia" });
    sim.act({ type: "passDj", playerId: "dj", to: "dj" });
    sim.act({ type: "passDj", playerId: "dj", to: "ninguem" });
    expect(sim.state.djId).toBe("dj");
  });

  it("não vale depois que a partida começou", () => {
    const sim = classic();
    sim.act({ type: "passDj", playerId: "dj", to: "ana" });
    expect(sim.state.djId).toBe("dj");
  });
});
