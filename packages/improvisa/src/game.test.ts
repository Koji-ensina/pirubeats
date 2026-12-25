import { describe, expect, it } from "vitest";
import { GAME, apply, createGame, currentTask, deckFor, pivotRound, tick, toPublic, type Action, type Effect, type GameState } from "./game";

const T = {
  ghostColdMs: 3000,
  chatGapMs: 500,
  chaosCooldownMs: 2000,
  pinMs: 1500,
  genreVoteMs: 1000,
  rouletteMs: 1000,
  writingFirstMs: 1000,
  writingMs: 1000,
  lastCallMs: 300,
  introMs: 1000,
  slideMs: 60_000,
  minSlideMs: 100,
  presenterGraceMs: 500,
  ratingMs: 800,
};

/** Relógio de teste que só anda para a frente. */
let clock = 1_000_000;
const later = (ms = 500) => (clock += ms);

/** Roda uma ação e exige que não dê erro. */
function run(state: GameState, action: Action, now = 0): { state: GameState; effects: Effect[] } {
  const r = apply(state, action, now);
  if (r.error) throw new Error(`${r.error.code}: ${r.error.message}`);
  return r;
}

function lobby(names: string[], seed = 7): GameState {
  let s = createGame({ code: "ABCD", seed, timings: T });
  names.forEach((n, i) => {
    s = run(s, { type: "join", playerId: `p${i}`, nickname: n, avatar: "🦊" }).state;
  });
  return s;
}

function startGame(names: string[], seed = 7): GameState {
  let s = lobby(names, seed);
  names.forEach((_, i) => {
    s = run(s, { type: "ready", playerId: `p${i}`, ready: true }).state;
  });
  return s;
}

const ids = (n: number) => Array.from({ length: n }, (_, i) => `p${i}`);

/** Todos votam no primeiro gênero oferecido; passa pela roleta e começa a escrever. */
function toWriting(names: string[], seed = 7): GameState {
  let s = startGame(names, seed);
  const first = s.room.genreVote!.options[0]!.id;
  for (const id of ids(names.length)) s = run(s, { type: "vote", playerId: id, genreId: first }, 10).state;
  expect(s.room.phase).toBe("roulette");
  s = tick(s, 5000).state;
  expect(s.room.phase).toBe("writing");
  return s;
}

function submitAll(s: GameState, label: string, now = 100): GameState {
  for (const id of s.seats) s = run(s, { type: "submit", playerId: id, title: `${label} de ${id}`, caption: "", emoji: "🙂" }, now).state;
  return s;
}

describe("lobby e início", () => {
  it("começa quando todos os conectados estão prontos (mínimo 3)", () => {
    let s = lobby(["Ana", "Beto", "Cris"]);
    s = run(s, { type: "ready", playerId: "p0", ready: true }).state;
    s = run(s, { type: "ready", playerId: "p1", ready: true }).state;
    expect(s.room.phase).toBe("lobby");
    s = run(s, { type: "ready", playerId: "p2", ready: true }, 50).state;
    expect(s.room.phase).toBe("genreVote");
    expect(s.room.genreVote?.options).toHaveLength(5);
    expect(s.room.phaseEndsAt).toBe(50 + T.genreVoteMs);
  });

  it("com menos de 3 jogadores não começa", () => {
    let s = lobby(["Ana", "Beto"]);
    s = run(s, { type: "ready", playerId: "p0", ready: true }).state;
    s = run(s, { type: "ready", playerId: "p1", ready: true }).state;
    expect(s.room.phase).toBe("lobby");
  });

  it("desmarcar 'pronto' funciona e quem sai não trava o início", () => {
    let s = lobby(["Ana", "Beto", "Cris", "Dani"]);
    s = run(s, { type: "ready", playerId: "p0", ready: true }).state;
    s = run(s, { type: "ready", playerId: "p0", ready: false }).state;
    expect(s.room.ready).toEqual([]);
    for (const id of ["p0", "p1", "p2"]) s = run(s, { type: "ready", playerId: id, ready: true }).state;
    expect(s.room.phase).toBe("lobby");
    s = run(s, { type: "leave", playerId: "p3" }).state;
    expect(s.room.phase).toBe("genreVote");
  });

  it("quem está sem conexão fica de fora da partida", () => {
    let s = lobby(["Ana", "Beto", "Cris", "Dani"]);
    s = run(s, { type: "disconnect", playerId: "p3" }).state;
    for (const id of ["p0", "p1", "p2"]) s = run(s, { type: "ready", playerId: id, ready: true }).state;
    expect(s.room.phase).toBe("genreVote");
    expect(s.seats).toEqual(["p0", "p1", "p2"]);
    expect(s.room.players.map((p) => p.id)).toEqual(["p0", "p1", "p2"]);
  });

  it("depois de começar, ninguém novo entra", () => {
    const s = startGame(["Ana", "Beto", "Cris"]);
    const r = apply(s, { type: "join", playerId: "x", nickname: "Novo", avatar: "🐙" }, 0);
    expect(r.error?.code).toBe("game_started");
    expect(r.state).toBe(s);
  });
});

describe("gênero e roleta", () => {
  it("mostra quem votou, mas não em quê", () => {
    let s = startGame(["Ana", "Beto", "Cris"]);
    s = run(s, { type: "vote", playerId: "p0", genreId: s.room.genreVote!.options[1]!.id }).state;
    expect(toPublic(s).genreVote?.voted).toEqual(["p0"]);
    expect(JSON.stringify(toPublic(s))).not.toContain('"votes"');
  });

  it("recusa voto em gênero fora da lista", () => {
    const s = startGame(["Ana", "Beto", "Cris"]);
    expect(apply(s, { type: "vote", playerId: "p0", genreId: "nao-existe" }, 0).error?.code).toBe("bad_request");
  });

  it("a roleta só sorteia entre os mais votados", () => {
    for (let seed = 1; seed <= 30; seed++) {
      let s = startGame(["Ana", "Beto", "Cris", "Dani", "Edu"], seed);
      const [a, b, c] = s.room.genreVote!.options;
      s = run(s, { type: "vote", playerId: "p0", genreId: a!.id }).state;
      s = run(s, { type: "vote", playerId: "p1", genreId: a!.id }).state;
      s = run(s, { type: "vote", playerId: "p2", genreId: b!.id }).state;
      s = run(s, { type: "vote", playerId: "p3", genreId: b!.id }).state;
      s = run(s, { type: "vote", playerId: "p4", genreId: c!.id }).state;
      expect(s.room.roulette?.candidates.map((o) => o.id).sort()).toEqual([a!.id, b!.id].sort());
      expect([a!.id, b!.id]).toContain(s.room.genre?.id);
    }
  });

  it("sem votos, sorteia entre todas as opções; o prazo acaba a votação", () => {
    let s = startGame(["Ana", "Beto", "Cris"]);
    s = tick(s, 500).state;
    expect(s.room.phase).toBe("genreVote");
    s = tick(s, T.genreVoteMs + 1).state;
    expect(s.room.phase).toBe("roulette");
    expect(s.room.roulette?.candidates).toHaveLength(5);
  });

  it("a roleta é determinística pela semente", () => {
    const a = toWriting(["Ana", "Beto", "Cris"], 99);
    const b = toWriting(["Ana", "Beto", "Cris"], 99);
    expect(a.room.genre).toEqual(b.room.genre);
  });
});

describe("criação dos slides em corrente", () => {
  it("cada um recebe uma tarefa para o deck de outra pessoa", () => {
    const s = toWriting(["Ana", "Beto", "Cris", "Dani"]);
    expect(s.room.writing).toEqual({ round: 1, rounds: 5, submitted: [], lastCall: false });
    const owners = s.seats.map((id) => currentTask(s, id)!.deckOwnerId);
    for (const [i, id] of s.seats.entries()) expect(owners[i]).not.toBe(id);
    expect(new Set(owners).size).toBe(4); // cada deck recebe exatamente um autor por rodada
    expect(currentTask(s, "p0")!.theme).toBeTruthy();
    expect(currentTask(s, "p0")!.previous).toBeNull();
  });

  it("a rodada 2 mostra o slide anterior do mesmo deck, escrito por outra pessoa", () => {
    let s = toWriting(["Ana", "Beto", "Cris", "Dani"]);
    const r1 = Object.fromEntries(s.seats.map((id) => [id, currentTask(s, id)!.deckOwnerId]));
    s = submitAll(s, "R1");
    expect(s.room.writing?.round).toBe(2);
    for (const id of s.seats) {
      const t = currentTask(s, id)!;
      expect(t.theme).toBeNull();
      expect(t.previous?.title).toMatch(/^R1 de p\d$/);
      expect(t.previous?.authorId).not.toBe(id);
      expect(t.deckOwnerId).not.toBe(id);
      expect(t.deckOwnerId).not.toBe(r1[id]); // nunca repete o mesmo deck
    }
  });

  it("todo deck tem 5 slides, mesmo com poucos jogadores, e ninguém escreve no próprio deck", () => {
    for (const names of [["A", "B", "C"], ["A", "B", "C", "D"], ["A", "B", "C", "D", "E", "F", "G"]]) {
      let s = toWriting(names);
      expect(s.room.writing?.rounds).toBe(GAME.rounds);
      for (let r = 1; r <= GAME.rounds; r++) s = submitAll(s, `R${r}`);
      expect(s.room.phase).toBe("intro");
      for (const deck of s.decks) {
        expect(deck.slides).toHaveLength(GAME.rounds);
        const authors = deck.slides.map((x) => x.authorId);
        expect(authors).not.toContain(deck.ownerId);
        for (let i = 1; i < authors.length; i++) expect(authors[i]).not.toBe(authors[i - 1]); // nunca o mesmo autor em sequência
      }
    }
  });

  it("deckFor: ninguém escreve no próprio deck e cada deck recebe um autor por rodada", () => {
    for (const n of [3, 4, 7, 12]) {
      for (let r = 1; r <= 5; r++) {
        const targets = Array.from({ length: n }, (_, a) => deckFor(a, r, n));
        expect(new Set(targets).size).toBe(n);
        targets.forEach((d, a) => expect(d).not.toBe(a));
      }
    }
  });

  it("a história pede a virada na rodada certa e o destino só chega ao autor dela", () => {
    let s = toWriting(["Ana", "Beto", "Cris", "Dani"]);
    const pr = pivotRound(GAME.rounds);
    expect(pr).toBe(4);
    const steps: string[] = [];
    for (let r = 1; r <= GAME.rounds; r++) {
      const task = currentTask(s, "p0")!;
      steps.push(task.step);
      if (r === pr) {
        const deck = s.decks.find((d) => d.ownerId === task.deckOwnerId)!;
        expect(task.pivot).toBe(deck.pivot);
      } else {
        expect(task.pivot).toBeNull();
      }
      // o destino nunca aparece no estado público
      for (const d of s.decks) expect(JSON.stringify(toPublic(s))).not.toContain(d.pivot);
      s = submitAll(s, `R${r}`);
    }
    expect(steps).toEqual(["open", "continue", "continue", "pivot", "close"]);
  });

  it("última chamada: quando 80% entregam, o resto tem só mais alguns segundos", () => {
    let s = toWriting(["A", "B", "C", "D", "E"]);
    const original = s.room.phaseEndsAt!;
    for (const id of ["p0", "p1", "p2"]) s = run(s, { type: "submit", playerId: id, title: "x", caption: "", emoji: "🙂" }, 5100).state;
    expect(s.room.writing?.lastCall).toBe(false);
    s = run(s, { type: "submit", playerId: "p3", title: "x", caption: "", emoji: "🙂" }, 5200).state;
    expect(s.room.writing?.lastCall).toBe(true);
    expect(s.room.phaseEndsAt).toBe(5200 + T.lastCallMs);
    expect(s.room.phaseEndsAt!).toBeLessThan(original);
    s = tick(s, 5200 + T.lastCallMs + 1).state;
    expect(s.room.writing?.round).toBe(2);
  });

  it("slides ainda não mostrados nunca aparecem no estado público", () => {
    let s = toWriting(["Ana", "Beto", "Cris"]);
    s = run(s, { type: "submit", playerId: "p0", title: "SEGREDO-123", caption: "", emoji: "🙂" }).state;
    expect(JSON.stringify(toPublic(s))).not.toContain("SEGREDO-123");
    expect(toPublic(s).writing?.submitted).toEqual(["p0"]);
  });

  it("valida o slide: título obrigatório, textos limitados, uma entrega por rodada", () => {
    const s = toWriting(["Ana", "Beto", "Cris"]);
    expect(apply(s, { type: "submit", playerId: "p0", title: "   ", caption: "", emoji: "" }, 0).error?.code).toBe("bad_request");
    const ok = run(s, { type: "submit", playerId: "p0", title: "x".repeat(200), caption: "y".repeat(500), emoji: "" }).state;
    expect(ok.submissions.p0!.title).toHaveLength(40);
    expect(ok.submissions.p0!.caption).toHaveLength(90);
    expect(ok.submissions.p0!.emoji).toBe("✨");
    expect(apply(ok, { type: "submit", playerId: "p0", title: "de novo", caption: "", emoji: "" }, 0).error?.code).toBe("not_allowed");
  });

  it("o prazo preenche quem não entregou com um slide em branco", () => {
    let s = toWriting(["Ana", "Beto", "Cris"]);
    s = run(s, { type: "submit", playerId: "p0", title: "Só eu", caption: "", emoji: "🙂" }).state;
    s = tick(s, 5000 + T.writingFirstMs + 1).state;
    expect(s.room.writing?.round).toBe(2);
    const all = s.decks.flatMap((d) => d.slides);
    expect(all).toHaveLength(3);
    expect(all.filter((x) => x.authorId !== "p0" && x.emoji !== "🙂")).toHaveLength(2); // curingas no lugar de quem não entregou
  });

  it("quem cai não trava a rodada e volta com a tarefa de novo", () => {
    let s = toWriting(["Ana", "Beto", "Cris"]);
    s = run(s, { type: "disconnect", playerId: "p2" }, 5050).state;
    s = run(s, { type: "submit", playerId: "p0", title: "a", caption: "", emoji: "🙂" }, 5100).state;
    s = run(s, { type: "submit", playerId: "p1", title: "b", caption: "", emoji: "🙂" }, 5200).state;
    expect(s.room.writing?.round).toBe(2);
    const back = run(s, { type: "reconnect", playerId: "p2" }, 5300);
    expect(back.effects).toContainEqual({ type: "task", to: "p2", task: currentTask(back.state, "p2") });
    expect(currentTask(back.state, "p2")).not.toBeNull();
  });
});

/** O assistente passa todos os slides da apresentação em curso. */
function playDeck(s: GameState): GameState {
  const count = s.room.presentation!.slideCount;
  const assistant = s.room.presentation!.assistantId;
  for (let i = 0; i < count; i++) s = run(s, { type: "next", playerId: assistant }, later(200)).state;
  return s.room.phase === "rating" ? closeRating(s) : s;
}

/** Deixa o prazo da avaliação passar. */
function closeRating(s: GameState): GameState {
  clock = Math.max(clock, s.room.phaseEndsAt! + 1);
  return tick(s, clock).state;
}

/** Fecha a abertura e deixa a próxima apresentação mostrando o primeiro slide. */
function openSlides(s: GameState): GameState {
  return tick(s, later(T.introMs + 10)).state;
}

describe("apresentação", () => {
  function toPresenting(names: string[]): GameState {
    let s = toWriting(names);
    for (let r = 1; r <= GAME.rounds; r++) s = submitAll(s, `R${r}`);
    expect(s.room.phase).toBe("intro");
    return openSlides(s);
  }

  it("sorteia ordem, apresentador (dono do deck) e assistente (outra pessoa)", () => {
    let s = toWriting(["Ana", "Beto", "Cris", "Dani"]);
    for (let r = 1; r <= GAME.rounds; r++) s = submitAll(s, `R${r}`);
    expect(s.room.order).toHaveLength(4);
    expect(new Set(s.room.order).size).toBe(4);
    const p = s.room.presentation!;
    expect(p.presenterId).toBe(s.room.order[0]);
    expect(p.assistantId).not.toBe(p.presenterId);
    expect(p.slide).toBeNull();
    s = openSlides(s);
    expect(s.room.phase).toBe("presenting");
    expect(s.room.presentation?.slide?.title).toMatch(/^R1 de /);
    expect(s.room.presentation?.slideCount).toBe(5);
  });

  it("só o assistente passa os slides, e só depois do tempo mínimo", () => {
    let s = toPresenting(["Ana", "Beto", "Cris"]);
    const p = s.room.presentation!;
    expect(apply(s, { type: "next", playerId: p.presenterId }, p.canAdvanceAt! + 10).error?.code).toBe("not_allowed");
    expect(apply(s, { type: "next", playerId: p.assistantId }, p.canAdvanceAt! - 1).error?.code).toBe("not_allowed"); // cedo demais
    s = run(s, { type: "next", playerId: p.assistantId }, later(200)).state;
    expect(s.room.presentation?.slideIndex).toBe(1);
    expect(s.room.presentation?.slide?.title).toMatch(/^R2 de /);
    // nada além do slide atual no estado público
    expect(JSON.stringify(toPublic(s))).not.toContain("R3 de");
  });

  it("o slide avança sozinho quando o tempo acaba, e o último slide encerra a apresentação", () => {
    let s = toPresenting(["Ana", "Beto", "Cris"]);
    const ends = s.room.presentation!.slideEndsAt!;
    expect(s.room.phaseEndsAt).toBe(ends);
    expect(tick(s, ends - 1).state.room.presentation!.slideIndex).toBe(0);
    s = tick(s, ends + 1).state;
    expect(s.room.presentation?.slideIndex).toBe(1);
    expect(s.room.presentation?.slideEndsAt).toBe(ends + 1 + T.slideMs);
    for (let i = 2; i <= 5; i++) s = tick(s, s.room.presentation!.slideEndsAt! + 1).state;
    expect(s.room.phase).toBe("rating");
    s = closeRating(s);
    expect(s.room.phase).toBe("intro");
    expect(s.room.presentation?.deckIndex).toBe(1);
  });

  it("a plateia pula por maioria simples; o apresentador não vota", () => {
    let s = toPresenting(["Ana", "Beto", "Cris", "Dani", "Edu"]);
    const p = s.room.presentation!;
    expect(p.skipNeeded).toBe(3); // 4 votantes → maioria = 3
    const t = later(200);
    expect(apply(s, { type: "skip", playerId: p.presenterId }, t).error?.code).toBe("not_allowed");
    const voters = s.seats.filter((id) => id !== p.presenterId);
    s = run(s, { type: "skip", playerId: voters[0]! }, t).state;
    s = run(s, { type: "skip", playerId: voters[0]! }, t).state; // repetir não conta duas vezes
    s = run(s, { type: "skip", playerId: voters[1]! }, t).state;
    expect(s.room.presentation?.slideIndex).toBe(0);
    expect(s.room.presentation?.skipVotes).toHaveLength(2);
    s = run(s, { type: "skip", playerId: voters[2]! }, t).state;
    expect(s.room.presentation?.slideIndex).toBe(1);
    expect(s.room.presentation?.skipVotes).toEqual([]);
  });

  it("depois do último slide vem o próximo apresentador e, por fim, o fim", () => {
    let s = toPresenting(["Ana", "Beto", "Cris"]);
    const presenters: string[] = [];
    for (let deck = 0; deck < 3; deck++) {
      presenters.push(s.room.presentation!.presenterId);
      expect(s.room.presentation!.deckIndex).toBe(deck);
      s = playDeck(s);
      if (deck < 2) {
        expect(s.room.phase).toBe("intro");
        s = openSlides(s);
      }
    }
    expect(s.room.phase).toBe("ended");
    expect(new Set(presenters).size).toBe(3);
  });

  it("no máximo 6 apresentações por partida", () => {
    let s = toWriting(["A", "B", "C", "D", "E", "F", "G", "H"]);
    for (let r = 1; r <= GAME.rounds; r++) s = submitAll(s, `R${r}`);
    expect(s.room.order).toHaveLength(GAME.maxPresentations);
    expect(s.room.presentation?.decks).toBe(GAME.maxPresentations);
  });

  it("apresentador que some por muito tempo perde a vez; assistente que some é sorteado de novo", () => {
    let s = toPresenting(["Ana", "Beto", "Cris", "Dani"]);
    const first = s.room.presentation!;
    const t0 = later(100);
    s = run(s, { type: "disconnect", playerId: first.assistantId }, t0).state;
    s = tick(s, t0 + 10).state;
    expect(s.room.presentation!.assistantId).not.toBe(first.assistantId);
    expect(s.room.presentation!.deckIndex).toBe(0);

    const t1 = later(100);
    s = run(s, { type: "disconnect", playerId: first.presenterId }, t1).state;
    expect(tick(s, t1 + 100).state.room.presentation!.deckIndex).toBe(0); // ainda dentro da tolerância
    s = tick(s, t1 + T.presenterGraceMs + 1).state;
    expect(s.room.presentation!.deckIndex).toBe(1);
    expect(s.room.presentation!.presenterId).not.toBe(first.presenterId);
  });

  it("depois do fim, qualquer um reinicia e todos voltam ao lobby", () => {
    let s = toPresenting(["Ana", "Beto", "Cris"]);
    for (let deck = 0; deck < 3; deck++) {
      s = playDeck(s);
      if (deck < 2) s = openSlides(s);
    }
    expect(s.room.phase).toBe("ended");
    s = run(s, { type: "restart", playerId: "p1" }).state;
    expect(s.room.phase).toBe("lobby");
    expect(s.room.players).toHaveLength(3);
    expect(s.room.genre).toBeNull();
    expect(s.room.order).toEqual([]);
  });
});

describe("moderação", () => {
  it("recusa apelido com palavrão e mascara palavrão nos slides", () => {
    const s = lobby(["Ana"]);
    expect(apply(s, { type: "join", playerId: "x", nickname: "Seu P0rra", avatar: "🦊" }, 0).error?.code).toBe("nickname_invalid");
    let w = toWriting(["Ana", "Beto", "Cris"]);
    w = run(w, { type: "submit", playerId: "p0", title: "Que merda é essa", caption: "vai se foder", emoji: "🙂" }).state;
    expect(w.submissions.p0!.title).toBe("Que m**** é essa");
    expect(w.submissions.p0!.caption).not.toMatch(/foder/);
  });
});

describe("chat da live", () => {
  function toPresenting(names: string[]): GameState {
    let s = toWriting(names);
    for (let r = 1; r <= GAME.rounds; r++) s = submitAll(s, `R${r}`);
    return openSlides(s);
  }

  it("só abre durante as apresentações e limita o ritmo de cada jogador", () => {
    const lobbyState = toWriting(["Ana", "Beto", "Cris"]);
    expect(apply(lobbyState, { type: "chat", playerId: "p0", text: "oi" }, later()).error?.code).toBe("not_allowed");
    let s = toPresenting(["Ana", "Beto", "Cris"]);
    const t = later(100);
    s = run(s, { type: "chat", playerId: "p0", text: "  Que   slide é esse?  " }, t).state;
    expect(s.room.feed.at(-1)).toMatchObject({ kind: "chat", name: "Ana", text: "Que slide é esse?" });
    expect(apply(s, { type: "chat", playerId: "p0", text: "de novo" }, t + 100).error?.code).toBe("not_allowed"); // rápido demais
    expect(apply(s, { type: "chat", playerId: "p0", text: "   " }, t + 900).error?.code).toBe("bad_request");
    s = run(s, { type: "chat", playerId: "p0", text: "de novo" }, t + 900).state;
    expect(s.room.feed).toHaveLength(2);
  });

  it("mascara palavrão, corta o texto e aceita só reações permitidas", () => {
    let s = toPresenting(["Ana", "Beto", "Cris"]);
    s = run(s, { type: "chat", playerId: "p1", text: "que merda " + "a".repeat(200) }, later()).state;
    expect(s.room.feed.at(-1)!.text.length).toBeLessThanOrEqual(80);
    expect(s.room.feed.at(-1)!.text).toMatch(/^que m\*+/);
    expect(apply(s, { type: "react", playerId: "p1", emoji: "💣" }, later()).error?.code).toBe("bad_request");
    s = run(s, { type: "react", playerId: "p1", emoji: "😂" }, later()).state;
    expect(s.room.feed.at(-1)).toMatchObject({ kind: "reaction", text: "😂" });
  });

  it("mantém só as últimas 40 mensagens", () => {
    let s = toPresenting(["Ana", "Beto", "Cris"]);
    for (let i = 0; i < 60; i++) s = run(s, { type: "chat", playerId: `p${i % 3}`, text: `m${i}` }, later(600)).state;
    expect(s.room.feed).toHaveLength(40);
    expect(s.room.feed.at(-1)!.text).toBe("m59");
    const ids = s.room.feed.map((f) => f.id);
    expect(ids).toEqual([...ids].sort((a, b) => a - b));
  });

  it("espectador fantasma puxa assunto quando o chat esfria, sem repetir e sem falar por cima da plateia", () => {
    let s = toPresenting(["Ana", "Beto", "Cris"]);
    const start = s.room.presentation!.slideEndsAt! - T.slideMs;
    expect(tick(s, start + 2000).state).toBe(s); // ainda cedo
    s = tick(s, start + T.ghostColdMs + 1).state;
    expect(s.room.feed).toHaveLength(1);
    const first = s.room.feed[0]!;
    expect(first.kind).toBe("ghost");
    expect(first.text).not.toContain("{slide}");
    // conversa da plateia segura o fantasma
    const t = start + T.ghostColdMs + 500;
    s = run(s, { type: "chat", playerId: "p0", text: "kkk" }, t).state;
    expect(tick(s, t + 2000).state).toBe(s);
    // esfriou de novo: outro fantasma, com outra frase
    s = tick(s, t + T.ghostColdMs + 1).state;
    const ghosts = s.room.feed.filter((f) => f.kind === "ghost");
    expect(ghosts).toHaveLength(2);
    expect(ghosts[1]!.text).not.toBe(ghosts[0]!.text);
  });

  it("caos: pergunta fixada some sozinha, chuva de emojis e voltar slide, com tempo de espera", () => {
    let s = toPresenting(["Ana", "Beto", "Cris", "Dani"]);
    const p = s.room.presentation!;
    const audience = s.seats.filter((id) => id !== p.presenterId);
    expect(apply(s, { type: "chaos", playerId: p.presenterId, kind: "pin" }, later()).error?.code).toBe("not_allowed");
    const t = later(100);
    s = run(s, { type: "chaos", playerId: audience[0]!, kind: "pin" }, t).state;
    expect(s.room.presentation!.pinned?.text).toBeTruthy();
    expect(s.room.presentation!.pinned!.until).toBe(t + T.pinMs);
    expect(apply(s, { type: "chaos", playerId: audience[0]!, kind: "rain" }, t + 100).error?.code).toBe("not_allowed"); // tempo de espera
    s = tick(s, t + T.pinMs + 1).state;
    expect(s.room.presentation!.pinned).toBeNull();
    s = run(s, { type: "chaos", playerId: audience[1]!, kind: "rain", emoji: "🦆" }, t + 100).state;
    expect(s.room.feed.at(-1)).toMatchObject({ kind: "rain", text: "🦆" });
    // voltar no primeiro slide não faz nada; depois de avançar, volta
    expect(apply(s, { type: "chaos", playerId: audience[2]!, kind: "back" }, t + 200).error?.code).toBe("not_allowed");
    s = run(s, { type: "next", playerId: p.assistantId }, later(300)).state;
    expect(s.room.presentation!.slideIndex).toBe(1);
    s = run(s, { type: "chaos", playerId: audience[2]!, kind: "back" }, later(100)).state;
    expect(s.room.presentation!.slideIndex).toBe(0);
    expect(s.room.presentation!.skipVotes).toEqual([]);
  });
});

describe("avaliação e resultado (M3)", () => {
  function toRating(names: string[]): GameState {
    let s = toWriting(names);
    for (let r = 1; r <= GAME.rounds; r++) s = submitAll(s, `R${r}`);
    s = openSlides(s);
    const count = s.room.presentation!.slideCount;
    const assistant = s.room.presentation!.assistantId;
    for (let i = 0; i < count; i++) s = run(s, { type: "next", playerId: assistant }, later(200)).state;
    return s;
  }

  it("depois do último slide a plateia avalia; só então vem a próxima apresentação", () => {
    let s = toRating(["Ana", "Beto", "Cris"]);
    expect(s.room.phase).toBe("rating");
    const r = s.room.rating!;
    expect(r.slides).toHaveLength(GAME.rounds);
    expect(r.slides.every((x) => x.authorId !== r.presenterId)).toBe(true);
    expect(r.pivotSlide).toBe(pivotRound(GAME.rounds) - 1);
    expect(r.pivot).toBeTruthy();
    expect(r.voted).toEqual([]);
    expect(s.room.phaseEndsAt).toBeGreaterThan(0);
    // todos votam → fecha antes do prazo
    const raters = s.seats.filter((id) => id !== r.presenterId);
    s = run(s, { type: "rate", playerId: raters[0]!, stars: 5, bestSlide: 1, pivotOk: true }, later(100)).state;
    expect(s.room.phase).toBe("rating");
    expect(s.room.rating!.voted).toEqual([raters[0]]);
    s = run(s, { type: "rate", playerId: raters[1]!, stars: 3, bestSlide: null, pivotOk: false }, later(100)).state;
    expect(s.room.phase).toBe("intro");
    expect(s.room.rating).toBeNull();
    expect(s.room.presentation!.deckIndex).toBe(1);
  });

  it("valida a avaliação: só plateia, 1 a 5 estrelas, slide existente; dá para mudar o voto", () => {
    let s = toRating(["Ana", "Beto", "Cris", "Dani"]);
    const r = s.room.rating!;
    const [a, b] = s.seats.filter((id) => id !== r.presenterId) as [string, string];
    const t = later(100);
    expect(apply(s, { type: "rate", playerId: r.presenterId, stars: 5 }, t).error?.code).toBe("not_allowed");
    expect(apply(s, { type: "rate", playerId: a, stars: 0 }, t).error?.code).toBe("bad_request");
    expect(apply(s, { type: "rate", playerId: a, stars: 6 }, t).error?.code).toBe("bad_request");
    expect(apply(s, { type: "rate", playerId: a, stars: 2.5 }, t).error?.code).toBe("bad_request");
    expect(apply(s, { type: "rate", playerId: a, stars: 4, bestSlide: 9 }, t).error?.code).toBe("bad_request");
    s = run(s, { type: "rate", playerId: a, stars: 1 }, t).state;
    s = run(s, { type: "rate", playerId: a, stars: 5, bestSlide: 0 }, t + 1).state; // mudou de ideia
    expect(s.room.rating!.voted).toEqual([a]);
    expect(s.ratings[0]![a]!.stars).toBe(5);
    expect(s.room.phase).toBe("rating");
    expect(b).toBeTruthy();
  });

  it("o prazo acaba e quem não votou fica de fora da média", () => {
    let s = toRating(["Ana", "Beto", "Cris"]);
    const r = s.room.rating!;
    const a = s.seats.find((id) => id !== r.presenterId)!;
    s = run(s, { type: "rate", playerId: a, stars: 4 }, later(50)).state;
    s = closeRating(s);
    expect(s.room.phase).toBe("intro");
    expect(s.ratings[0]).toEqual({ [a]: { stars: 4, bestSlide: null, pivotOk: null } });
  });

  it("no fim: ranking por média, melhor slide, melhor virada e a corrente com os autores", () => {
    let s = toRating(["Ana", "Beto", "Cris"]);
    const order = s.deckOrder.length;
    expect(order).toBe(3);
    for (let pos = 0; pos < 3; pos++) {
      const r = s.room.rating!;
      expect(r.deckIndex).toBe(pos);
      const raters = s.seats.filter((id) => id !== r.presenterId);
      // a primeira apresentação é a melhor (5 estrelas); a segunda 3; a terceira 1
      const stars = [5, 3, 1][pos]!;
      const pivot = r.pivotSlide;
      for (const id of raters) s = run(s, { type: "rate", playerId: id, stars, bestSlide: pos === 1 ? pivot : 0, pivotOk: pos === 1 }, later(50)).state;
      if (pos < 2) {
        expect(s.room.phase).toBe("intro");
        s = openSlides(s);
        for (let i = 0; i < 5; i++) s = run(s, { type: "next", playerId: s.room.presentation!.assistantId }, later(200)).state;
      }
    }
    expect(s.room.phase).toBe("ended");
    const res = s.room.results!;
    expect(res.ranking.map((x) => x.avg)).toEqual([5, 3, 1]);
    expect(res.ranking[0]!.deckIndex).toBe(0);
    expect(res.ranking[0]!.votes).toBe(2);
    // melhor slide: o da virada da apresentação 2 (2 escolhas) vence o slide 0 de cada uma (2 + 2 = empate por apresentação, 1ª que atingiu fica)
    expect(res.bestSlide!.picks).toBe(2);
    expect(res.bestPivot).toMatchObject({ ownerId: res.chains[1]!.ownerId, yes: 2 });
    expect(res.bestPivot!.destination).toBe(res.chains[1]!.pivot);
    expect(res.chains).toHaveLength(3);
    for (const c of res.chains) {
      expect(c.slides).toHaveLength(5);
      expect(c.slides.every((x) => x.authorId !== c.ownerId)).toBe(true);
      expect(c.theme).toBeTruthy();
    }
    // reiniciar limpa tudo
    s = run(s, { type: "restart", playerId: "p0" }).state;
    expect(s.room.results).toBeNull();
    expect(s.room.rating).toBeNull();
    expect(s.ratings).toEqual({});
  });

  it("sem plateia ou com o apresentador fora, não há avaliação", () => {
    let s = toWriting(["Ana", "Beto", "Cris"]);
    for (let r = 1; r <= GAME.rounds; r++) s = submitAll(s, `R${r}`);
    s = openSlides(s);
    const p = s.room.presentation!;
    for (const id of s.seats.filter((x) => x !== p.presenterId)) s = run(s, { type: "disconnect", playerId: id }, later(10)).state;
    for (let i = 0; i < 5; i++) s = tick(s, s.room.presentation!.slideEndsAt! + 1).state;
    expect(s.room.phase).not.toBe("rating");
  });
});
