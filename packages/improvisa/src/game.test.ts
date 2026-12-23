import { describe, expect, it } from "vitest";
import { apply, createGame, currentTask, tick, toPublic, type Action, type Effect, type GameState } from "./game";

const T = { genreVoteMs: 1000, rouletteMs: 1000, writingMs: 1000, introMs: 1000, presenterGraceMs: 500 };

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
    expect(s.room.writing).toEqual({ round: 1, rounds: 3, submitted: [] });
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

  it("limita a 4 rodadas e cada deck recebe slides de autores diferentes", () => {
    let s = toWriting(["A", "B", "C", "D", "E", "F", "G"]);
    expect(s.room.writing?.rounds).toBe(4);
    for (let r = 1; r <= 4; r++) s = submitAll(s, `R${r}`);
    expect(s.room.phase).toBe("intro");
    for (const deck of s.decks) {
      expect(deck.slides).toHaveLength(4);
      expect(new Set(deck.slides.map((x) => x.authorId)).size).toBe(4);
      expect(deck.slides.map((x) => x.authorId)).not.toContain(deck.ownerId);
    }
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
    s = tick(s, 5000 + T.writingMs + 1).state;
    expect(s.room.writing?.round).toBe(2);
    const all = s.decks.flatMap((d) => d.slides);
    expect(all.filter((x) => x.title === "…")).toHaveLength(2);
  });

  it("quem cai não trava a rodada e volta com a tarefa de novo", () => {
    let s = toWriting(["Ana", "Beto", "Cris"]);
    s = run(s, { type: "disconnect", playerId: "p2" }, 6000).state;
    s = run(s, { type: "submit", playerId: "p0", title: "a", caption: "", emoji: "🙂" }, 6100).state;
    s = run(s, { type: "submit", playerId: "p1", title: "b", caption: "", emoji: "🙂" }, 6200).state;
    expect(s.room.writing?.round).toBe(2);
    const back = run(s, { type: "reconnect", playerId: "p2" }, 6300);
    expect(back.effects).toContainEqual({ type: "task", to: "p2", task: currentTask(back.state, "p2") });
    expect(currentTask(back.state, "p2")).not.toBeNull();
  });
});

/** O assistente passa todos os slides da apresentação em curso. */
function playDeck(s: GameState): GameState {
  const count = s.room.presentation!.slideCount;
  const assistant = s.room.presentation!.assistantId;
  for (let i = 0; i < count; i++) s = run(s, { type: "next", playerId: assistant }).state;
  return s;
}

describe("apresentação", () => {
  function toPresenting(names: string[]): GameState {
    let s = toWriting(names);
    const rounds = s.room.writing!.rounds;
    for (let r = 1; r <= rounds; r++) s = submitAll(s, `R${r}`);
    expect(s.room.phase).toBe("intro");
    return tick(s, 1e6).state;
  }

  it("sorteia ordem, apresentador (dono do deck) e assistente (outra pessoa)", () => {
    let s = toWriting(["Ana", "Beto", "Cris", "Dani"]);
    for (let r = 1; r <= 3; r++) s = submitAll(s, `R${r}`);
    expect(s.room.order).toHaveLength(4);
    expect(new Set(s.room.order).size).toBe(4);
    const p = s.room.presentation!;
    expect(p.presenterId).toBe(s.room.order[0]);
    expect(p.assistantId).not.toBe(p.presenterId);
    expect(p.slide).toBeNull();
    s = tick(s, 1e6).state;
    expect(s.room.phase).toBe("presenting");
    expect(s.room.presentation?.slide?.title).toMatch(/^R1 de /);
  });

  it("só o assistente passa os slides, um de cada vez", () => {
    let s = toPresenting(["Ana", "Beto", "Cris"]);
    const p = s.room.presentation!;
    expect(apply(s, { type: "next", playerId: p.presenterId }, 0).error?.code).toBe("not_allowed");
    s = run(s, { type: "next", playerId: p.assistantId }).state;
    expect(s.room.presentation?.slideIndex).toBe(1);
    expect(s.room.presentation?.slide?.title).toMatch(/^R2 de /);
    // nada além do slide atual no estado público
    expect(JSON.stringify(toPublic(s))).not.toContain("R3 de");
  });

  it("a plateia pula por maioria simples; o apresentador não vota", () => {
    let s = toPresenting(["Ana", "Beto", "Cris", "Dani", "Edu"]);
    const p = s.room.presentation!;
    expect(p.skipNeeded).toBe(3); // 4 votantes → maioria = 3
    expect(apply(s, { type: "skip", playerId: p.presenterId }, 0).error?.code).toBe("not_allowed");
    const voters = s.seats.filter((id) => id !== p.presenterId);
    s = run(s, { type: "skip", playerId: voters[0]! }).state;
    s = run(s, { type: "skip", playerId: voters[0]! }).state; // repetir não conta duas vezes
    s = run(s, { type: "skip", playerId: voters[1]! }).state;
    expect(s.room.presentation?.slideIndex).toBe(0);
    expect(s.room.presentation?.skipVotes).toHaveLength(2);
    s = run(s, { type: "skip", playerId: voters[2]! }).state;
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
        s = tick(s, 1e6 + deck * 1e6 + 1e6).state;
      }
    }
    expect(s.room.phase).toBe("ended");
    expect(new Set(presenters).size).toBe(3);
  });

  it("apresentador que some por muito tempo perde a vez; assistente que some é sorteado de novo", () => {
    let s = toPresenting(["Ana", "Beto", "Cris", "Dani"]);
    const first = s.room.presentation!;
    s = run(s, { type: "disconnect", playerId: first.assistantId }, 2e6).state;
    s = tick(s, 2e6 + 10).state;
    expect(s.room.presentation!.assistantId).not.toBe(first.assistantId);
    expect(s.room.presentation!.deckIndex).toBe(0);

    s = run(s, { type: "disconnect", playerId: first.presenterId }, 3e6).state;
    expect(tick(s, 3e6 + 100).state.room.presentation!.deckIndex).toBe(0); // ainda dentro da tolerância
    s = tick(s, 3e6 + T.presenterGraceMs + 1).state;
    expect(s.room.presentation!.deckIndex).toBe(1);
    expect(s.room.presentation!.presenterId).not.toBe(first.presenterId);
  });

  it("depois do fim, qualquer um reinicia e todos voltam ao lobby", () => {
    let s = toPresenting(["Ana", "Beto", "Cris"]);
    for (let deck = 0; deck < 3; deck++) {
      s = playDeck(s);
      if (deck < 2) s = tick(s, (deck + 2) * 1e7).state;
    }
    expect(s.room.phase).toBe("ended");
    s = run(s, { type: "restart", playerId: "p1" }).state;
    expect(s.room.phase).toBe("lobby");
    expect(s.room.players).toHaveLength(3);
    expect(s.room.genre).toBeNull();
    expect(s.room.order).toEqual([]);
  });
});
