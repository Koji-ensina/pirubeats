import "./ipcGuard.test-setup.js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client, type Room } from "@colyseus/sdk";
import { IMPROVISA_ROOM, type PublicRoomState, type ServerMessages, type WritingTask } from "@cronobeat/improvisa";
import { startApp, type RunningApp } from "./app.js";
import { StaticPreviewResolver } from "./preview.js";

class Seat {
  state: PublicRoomState | undefined;
  /** Tarefas privadas recebidas (a última é a vigente; null = nada a fazer). */
  tasks: (WritingTask | null)[] = [];
  errors: string[] = [];
  token = "";
  playerId = "";
  constructor(public room: Room) {
    room.onMessage("state", (m: ServerMessages["state"]) => (this.state = m.state));
    room.onMessage("task", (m: WritingTask | null) => this.tasks.push(m));
    room.onMessage("error", (m: ServerMessages["error"]) => this.errors.push(m.code));
    room.onMessage("welcome", (m: ServerMessages["welcome"]) => {
      this.token = m.reconnectToken;
      this.playerId = m.playerId ?? "";
    });
  }
}

async function waitFor<T>(fn: () => T | undefined | false, label: string, timeoutMs = 5000): Promise<T> {
  const start = Date.now();
  for (;;) {
    const v = fn();
    if (v) return v;
    if (Date.now() - start > timeoutMs) throw new Error(`timeout: ${label}`);
    await new Promise((r) => setTimeout(r, 10));
  }
}

let app: RunningApp;
let dataDir: string;
const client = () => new Client(app.url.replace(/^http/, "ws"));

beforeAll(async () => {
  dataDir = await mkdtemp(join(tmpdir(), "improvisa-test-"));
  app = await startApp({
    port: 0,
    dataDir,
    previews: new StaticPreviewResolver(),
    tickMs: 25,
    improvisaTimings: { genreVoteMs: 600, rouletteMs: 200, writingFirstMs: 5000, writingMs: 5000, lastCallMs: 2000, introMs: 200, ratingMs: 4000, slideMs: 20_000, minSlideMs: 50 },
  });
});

afterAll(async () => {
  await app?.close();
  await rm(dataDir, { recursive: true, force: true });
});

async function createTv() {
  const tv = new Seat(await client().create(IMPROVISA_ROOM, { role: "tv", mode: "role" }));
  await waitFor(() => tv.state, "estado da TV");
  return tv;
}

const joinPlayer = async (code: string, nickname: string, avatar = "🦊") => {
  const p = new Seat(await client().joinById(code, { role: "player", nickname, avatar }));
  await waitFor(() => p.state?.players.some((x) => x.id === p.playerId), `entrada de ${nickname}`);
  return p;
};

describe("sala do Improvisa", () => {
  it("a TV cria a sala e os celulares entram pelo código", async () => {
    const tv = await createTv();
    const code = tv.state!.code;
    expect(code).toMatch(/^[A-Z]{4}$/);
    expect(tv.state).toMatchObject({ mode: "role", phase: "lobby", tvConnected: true, players: [] });

    const info = await (await fetch(`${app.url}/improvisa/rooms/${code}`)).json();
    expect(info).toMatchObject({ code, players: 0, tvConnected: true });

    const ana = await joinPlayer(code, "Ana");
    const beto = await joinPlayer(code, "Beto", "🐙");
    await waitFor(() => tv.state?.players.length === 2, "TV vê os dois");
    expect(tv.state?.players.map((p) => p.nickname)).toEqual(["Ana", "Beto"]);
    expect(ana.state?.players).toHaveLength(2);
    expect(beto.state?.code).toBe(code);
  });

  it("recusa apelido repetido e vazio", async () => {
    const tv = await createTv();
    const code = tv.state!.code;
    await joinPlayer(code, "Ana");
    await expect(client().joinById(code, { role: "player", nickname: "ana", avatar: "🦊" })).rejects.toThrow(/apelido/i);
    await expect(client().joinById(code, { role: "player", nickname: "  ", avatar: "🦊" })).rejects.toThrow(/apelido/i);
  });

  it("não aceita uma segunda TV nem sala inexistente", async () => {
    const tv = await createTv();
    await expect(client().joinById(tv.state!.code, { role: "tv" })).rejects.toThrow(/TV/);
    await expect(client().joinById("ZZZZ", { role: "player", nickname: "Ana", avatar: "🦊" })).rejects.toThrow();
    expect((await fetch(`${app.url}/improvisa/rooms/ZZZZ`)).status).toBe(404);
  });

  it("quem sai some da lista; quem cai fica como desconectado e volta pelo token", async () => {
    const tv = await createTv();
    const code = tv.state!.code;
    const ana = await joinPlayer(code, "Ana");
    const beto = await joinPlayer(code, "Beto");
    await waitFor(() => tv.state?.players.length === 2, "dois jogadores");

    await beto.room.leave(true);
    await waitFor(() => tv.state?.players.length === 1, "Beto saiu");

    // Recarregou a página: volta pelo token e é o mesmo jogador (não cria outro).
    const token = ana.token;
    const id = ana.playerId;
    ana.room.connection.close(3001);
    await waitFor(() => tv.state?.players[0]?.connected === false, "Ana aparece desconectada");
    const back = new Seat(await client().joinById(code, { role: "player", reconnectToken: token }));
    await waitFor(() => back.state?.players[0]?.connected === true, "Ana voltou");
    expect(back.playerId).toBe(id);
    expect(tv.state?.players).toHaveLength(1);
  });

  it("a TV recarregada volta para a mesma sala", async () => {
    const tv = await createTv();
    const code = tv.state!.code;
    const token = tv.token;
    tv.room.connection.close(3001);
    const again = new Seat(await client().joinById(code, { role: "tv", reconnectToken: token }));
    await waitFor(() => again.state?.tvConnected === true, "TV de volta");
    expect(again.state?.code).toBe(code);
  });
});

describe("partida completa", () => {
  it("da votação do gênero até o fim, sem vazar slides", async () => {
    const tv = await createTv();
    const code = tv.state!.code;
    const players = [await joinPlayer(code, "Ana"), await joinPlayer(code, "Beto"), await joinPlayer(code, "Cris")];
    const byId = new Map(players.map((p) => [p.playerId, p]));
    const lastTask = (p: Seat) => p.tasks[p.tasks.length - 1] ?? null;

    // Pronto de todos → votação do gênero
    for (const p of players) p.room.send("ready", { ready: true });
    await waitFor(() => tv.state?.phase === "genreVote", "votação do gênero");
    const options = tv.state!.genreVote!.options;
    expect(options).toHaveLength(5);
    for (const p of players) p.room.send("vote", { genreId: options[0]!.id });
    await waitFor(() => tv.state?.phase === "roulette", "roleta");
    expect(tv.state?.genre?.id).toBe(options[0]!.id);

    // Criação: cada um recebe a própria tarefa (e a TV nenhuma)
    await waitFor(() => tv.state?.phase === "writing", "criação");
    await waitFor(() => players.every((p) => lastTask(p)?.round === 1), "tarefas da rodada 1");
    expect(tv.tasks).toEqual([]);
    for (const p of players) {
      const t = lastTask(p)!;
      expect(t.theme).toBeTruthy();
      expect(t.deckOwnerId).not.toBe(p.playerId);
    }
    const ROUNDS = 5;
    const steps: string[] = [];
    for (let r = 1; r <= ROUNDS; r++) {
      await waitFor(() => players.every((p) => lastTask(p)?.round === r), `tarefas da rodada ${r}`);
      for (const p of players) {
        const t = lastTask(p)!;
        if (p === players[0]) steps.push(t.step);
        if (r === 1) expect(t.previous).toBeNull();
        else {
          expect(t.previous?.title).toMatch(new RegExp(`^S${r - 1} de `));
          expect(t.previous?.authorId).not.toBe(p.playerId);
        }
        expect(t.deckOwnerId).not.toBe(p.playerId);
        expect(Boolean(t.pivot)).toBe(t.step === "pivot"); // o destino da virada só chega ao autor da rodada da virada
      }
      // nada dos slides entregues aparece para a TV
      expect(JSON.stringify(tv.state)).not.toContain(`S${r} de`);
      for (const p of players) p.room.send("submit", { title: `S${r} de ${p.playerId}`, caption: `virada ${r}`, emoji: "🕷️" });
    }
    expect(steps).toEqual(["open", "continue", "continue", "pivot", "close"]);

    // Apresentação: a TV só vê o slide da vez
    await waitFor(() => tv.state?.phase === "intro", "abertura");
    await waitFor(() => tv.state?.phase === "presenting", "apresentação");
    for (let deck = 0; deck < 3; deck++) {
      const p = tv.state!.presentation!;
      expect(p.deckIndex).toBe(deck);
      expect(p.slideCount).toBe(ROUNDS);
      const presenter = byId.get(p.presenterId)!;
      const assistant = byId.get(p.assistantId)!;
      // quem não é assistente não passa slide
      presenter.room.send("next", {});
      await waitFor(() => presenter.errors.includes("not_allowed"), "recusou o apresentador");
      for (let i = 0; i < ROUNDS; i++) {
        expect(tv.state?.presentation?.slide?.title).toMatch(new RegExp(`^S${i + 1} de `));
        expect(JSON.stringify(tv.state)).not.toContain(`S${i + 2} de`); // o próximo slide nunca sai antes da hora
        await new Promise((r) => setTimeout(r, 90)); // passa do tempo mínimo do slide
        assistant.room.send("next", {});
        if (i < ROUNDS - 1) await waitFor(() => tv.state?.presentation?.slideIndex === i + 1 && tv.state.presentation.deckIndex === deck, `slide ${i + 2}`);
      }
      // a plateia avalia; todos votando, a avaliação fecha antes do prazo
      await waitFor(() => tv.state?.phase === "rating", "avaliação");
      expect(tv.state?.rating?.slides).toHaveLength(ROUNDS);
      for (const q of players.filter((x) => x.playerId !== p.presenterId)) q.room.send("rate", { stars: 3 + deck, bestSlide: 1, pivotOk: deck !== 1 });
      if (deck < 2) await waitFor(() => tv.state?.presentation?.deckIndex === deck + 1 && tv.state.phase === "presenting", "próxima apresentação");
    }
    await waitFor(() => tv.state?.phase === "ended", "fim");
    const results = tv.state!.results!;
    expect(results.ranking.map((r) => r.avg)).toEqual([5, 4, 3]);
    expect(results.chains).toHaveLength(3);
    expect(results.chains.every((c) => c.slides.length === ROUNDS)).toBe(true);
    expect(results.bestSlide?.picks).toBe(2);
    expect(results.bestPivot?.yes).toBeGreaterThan(0);

    // Jogar de novo
    players[0]!.room.send("restart", {});
    await waitFor(() => tv.state?.phase === "lobby" && tv.state.players.length === 3, "de volta ao lobby");
  });

  it("pular slide por maioria simples e quem chega tarde não entra", async () => {
    const tv = await createTv();
    const code = tv.state!.code;
    const players = [await joinPlayer(code, "Ana"), await joinPlayer(code, "Beto"), await joinPlayer(code, "Cris")];
    for (const p of players) p.room.send("ready", { ready: true });
    await expect(client().joinById(code, { role: "player", nickname: "Atrasado", avatar: "🐙" })).rejects.toThrow(/começou/i);
    await waitFor(() => tv.state?.phase === "writing", "criação", 8000);
    for (let r = 1; r <= 5; r++) {
      await waitFor(() => players.every((p) => p.tasks[p.tasks.length - 1]?.round === r), `tarefas ${r}`);
      for (const p of players) p.room.send("submit", { title: `R${r}`, caption: "", emoji: "🙂" });
    }
    await waitFor(() => tv.state?.phase === "presenting", "apresentação");
    const pres = tv.state!.presentation!;
    const audience = players.filter((p) => p.playerId !== pres.presenterId);
    expect(pres.skipNeeded).toBe(2);
    // chat da live: mensagem, reação e caos chegam à TV; o apresentador não causa caos
    audience[1]!.room.send("chat", { text: "Boa, " + "x".repeat(200) });
    await waitFor(() => tv.state?.feed.some((f) => f.kind === "chat" && f.text.startsWith("Boa, ")), "mensagem no chat");
    expect(tv.state!.feed.find((f) => f.kind === "chat")!.text.length).toBeLessThanOrEqual(80);
    audience[0]!.room.send("react", { emoji: "🔥" });
    await waitFor(() => tv.state?.feed.some((f) => f.kind === "reaction"), "reação");
    players.find((p) => p.playerId === pres.presenterId)!.room.send("chaos", { kind: "pin" });
    audience[0]!.room.send("chaos", { kind: "pin" });
    await waitFor(() => !!tv.state?.presentation?.pinned, "pergunta fixada");
    expect(tv.state?.presentation?.pinned?.text).toBeTruthy();
    await new Promise((r) => setTimeout(r, 90)); // passa do tempo mínimo do slide
    audience[0]!.room.send("skip", {});
    await waitFor(() => tv.state?.presentation?.skipVotes.length === 1, "1 voto");
    expect(tv.state?.presentation?.slideIndex).toBe(0);
    audience[1]!.room.send("skip", {});
    await waitFor(() => tv.state?.presentation?.slideIndex === 1, "pulou");
  });
});
