import "./ipcGuard.test-setup.js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client, type Room } from "@colyseus/sdk";
import { ROOM_NAME, type PublicRoomState, type ServerMessages, type Song } from "@cronobeat/shared";
import { isSlotCorrect } from "@cronobeat/engine";
import { FIXTURE_CATALOG, startApp, type RunningApp } from "./app.js";
import { DeezerPreviewResolver, StaticPreviewResolver } from "./preview.js";

type Msg = { [K in keyof ServerMessages]: { type: K; body: ServerMessages[K] } }[keyof ServerMessages];

class Player {
  messages: Msg[] = [];
  playerId = "";
  token = "";
  constructor(
    public name: string,
    public room: Room,
  ) {
    for (const type of ["state", "djPlay", "djStop", "error", "guessAck", "welcome"] as const) {
      room.onMessage(type, (body: never) => {
        this.messages.push({ type, body } as Msg);
        if (type === "welcome") {
          const w = body as ServerMessages["welcome"];
          this.playerId = w.playerId;
          this.token = w.reconnectToken;
        }
      });
    }
  }
  get state(): PublicRoomState | undefined {
    for (let i = this.messages.length - 1; i >= 0; i--) {
      const m = this.messages[i] as Msg;
      if (m.type === "state") return m.body.state;
    }
    return undefined;
  }
  of<K extends keyof ServerMessages>(type: K): ServerMessages[K][] {
    return this.messages.filter((m) => m.type === type).map((m) => m.body as ServerMessages[K]);
  }
  send(type: string, body: unknown = {}) {
    this.room.send(type as never, body as never);
  }
}

async function waitFor<T>(fn: () => T | undefined | false | Promise<T | undefined>, label: string, timeoutMs = 5000): Promise<T> {
  const start = Date.now();
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() - start > timeoutMs) throw new Error(`timeout: ${label}`);
    await new Promise((r) => setTimeout(r, 10));
  }
}

let app: RunningApp;
let dataDir: string;
let catalog: Song[];

beforeAll(async () => {
  dataDir = await mkdtemp(join(tmpdir(), "cronobeat-test-"));
  catalog = JSON.parse(await readFile(FIXTURE_CATALOG, "utf8")) as Song[];
  app = await startApp({ port: 0, dataDir, previews: new StaticPreviewResolver(), tickMs: 25 });
});

afterAll(async () => {
  await app?.close();
  await rm(dataDir, { recursive: true, force: true });
});

describe("HTTP", () => {
  it("health, decks e put", async () => {
    const health = await (await fetch(`${app.url}/health`)).json();
    expect(health.ok).toBe(true);
    const decks = (await (await fetch(`${app.url}/decks`)).json()) as { id: string; count: number }[];
    expect(decks[0]).toMatchObject({ id: "basic", count: catalog.length });
    const basic = await (await fetch(`${app.url}/decks/basic`)).json();
    expect(basic.songs).toHaveLength(catalog.length);
    expect((await fetch(`${app.url}/decks/nao-existe`)).status).toBe(404);

    const put = await fetch(`${app.url}/decks/festa`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "Festa", songs: catalog.slice(0, 5) }),
    });
    expect(put.status).toBe(200);
    expect(await put.json()).toMatchObject({ id: "festa", name: "Festa", count: 5, kind: "custom" });
    // substitui (revisão de anos), mantém o nome
    const fixed = catalog.slice(0, 4).map((s) => ({ ...s, year: s.year + 1 }));
    const put2 = await fetch(`${app.url}/decks/festa`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(fixed),
    });
    expect(await put2.json()).toMatchObject({ name: "Festa", count: 4 });
    const festa = await (await fetch(`${app.url}/decks/festa`)).json();
    expect(festa.songs[0].year).toBe(catalog[0]!.year + 1);

    const bad = await fetch(`${app.url}/decks/festa`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ songs: [{ id: "x", artist: "a", title: "b", year: "1999" }] }),
    });
    expect(bad.status).toBe(400);
    const forbidden = await fetch(`${app.url}/decks/basic`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(catalog),
    });
    expect(forbidden.status).toBe(403);
    expect((await fetch(`${app.url}/rooms/ZZZZ`)).status).toBe(404);
  });
});

describe("sala Colyseus", () => {
  it("DJ + 2 jogadores: partida clássica curta até o fim, sem vazamento", async () => {
    const client = new Client(app.url);
    const dj = new Player(
      "dj",
      await client.create(ROOM_NAME, {
        nickname: "DJ",
        avatar: "🎧",
        config: { mode: "classic", targetCards: 3, turnSeconds: 10, challengeSeconds: 3 },
      }),
    );
    const code = dj.room.roomId;
    expect(code).toMatch(/^[A-Z]{4}$/);
    await waitFor(() => dj.playerId && dj.state, "welcome do DJ");

    const info = await (await fetch(`${app.url}/rooms/${code.toLowerCase()}`)).json();
    expect(info).toMatchObject({ code, phase: "lobby", players: 1, roomName: ROOM_NAME });

    const ana = new Player("ana", await client.joinById(code, { nickname: "Ana", avatar: "🦊" }));
    const bia = new Player("bia", await client.joinById(code, { nickname: "Bia", avatar: "🐼" }));
    const all = [dj, ana, bia];
    await waitFor(() => all.every((p) => p.state?.players.length === 3), "3 jogadores no estado");
    expect(dj.state?.players.find((p) => p.isDj)?.id).toBe(dj.playerId);
    expect(dj.state?.config.targetCards).toBe(3);

    // Não-DJ não pode começar.
    ana.send("start");
    await waitFor(() => ana.of("error").some((e) => e.code === "not_dj"), "erro not_dj");

    const titles = catalog.flatMap((s) => [s.title, s.artist]);
    const songByDeezer = new Map(catalog.map((s) => [s.deezerId, s]));
    const byPlayer = new Map(all.map((p) => [p.playerId, p]));
    const acted = new Set<string>();
    let currentSong: Song | undefined;

    dj.room.onMessage("djPlay", (cmd: ServerMessages["djPlay"]) => {
      const id = Number(/preview\/(\d+)\.mp3$/.exec(cmd.previewUrl ?? "")?.[1]);
      currentSong = songByDeezer.get(id);
    });

    // Bot simples: quem é da vez acerta; os outros desafiam um slot livre se der.
    const drive = (state: PublicRoomState) => {
      const key = `${state.round}:${state.phase}`;
      if (state.phase === "turn" && state.activePlayerId && currentSong && !acted.has(key)) {
        const me = state.players.find((p) => p.id === state.activePlayerId)!;
        let slot = 0;
        while (!isSlotCorrect(me.timeline, slot, currentSong.year)) slot++;
        acted.add(key);
        byPlayer.get(me.id)!.send("place", { slot });
      } else if (state.phase === "challenge" && !acted.has(key)) {
        acted.add(key);
        const active = state.players.find((p) => p.id === state.activePlayerId)!;
        const free = [...Array(active.timeline.length + 1).keys()].filter((s) => s !== state.pendingSlot);
        for (const p of all) {
          if (p.playerId === state.activePlayerId) continue;
          const s = free.shift();
          if (s !== undefined) p.send("challenge", { slot: s });
        }
      } else if (state.phase === "reveal" && !acted.has(key)) {
        acted.add(key);
        bia.send("reportYear", { songId: state.reveal!.card.songId, note: "teste" });
        dj.send("next");
      }
    };
    dj.room.onMessage("state", (m: ServerMessages["state"]) => drive(m.state));
    // o djPlay pode chegar depois do state da rodada: tenta de novo quando chegar
    dj.room.onMessage("djPlay", () => setTimeout(() => dj.state && drive(dj.state), 0));

    dj.send("start");
    const final = await waitFor(() => (dj.state?.phase === "ended" ? dj.state : undefined), "fim da partida", 20000);
    await waitFor(() => all.every((p) => p.state?.phase === "ended"), "todos veem o fim");

    expect(final.winnerId).toBeDefined();
    const winner = final.players.find((p) => p.id === final.winnerId)!;
    expect(winner.timeline.length).toBeGreaterThanOrEqual(3);
    expect(final.round).toBeGreaterThanOrEqual(2);

    // Só o DJ recebe djPlay/djStop, sempre com prévia resolvida.
    expect(dj.of("djPlay").length).toBeGreaterThanOrEqual(final.round);
    for (const cmd of dj.of("djPlay")) {
      expect(cmd.source).toBe("deezer");
      expect(cmd.previewUrl).toMatch(/^https:\/\/cdn\.test\/preview\/\d+\.mp3$/);
      expect(cmd.nowPlaying).toBeUndefined();
    }
    for (const p of [ana, bia]) {
      expect(p.of("djPlay")).toHaveLength(0);
      expect(p.of("djStop")).toHaveLength(0);
    }

    // Ninguém (DJ inclusive) recebe título/artista fora das linhas do tempo antes da revelação.
    for (const p of all) {
      for (const m of p.messages) {
        if (m.type === "djPlay") continue;
        if (m.type === "state" && (m.body.state.phase === "reveal" || m.body.state.phase === "ended")) continue;
        const clone = structuredClone(m.body) as { state?: PublicRoomState };
        if (clone.state) for (const pl of clone.state.players) pl.timeline = [];
        const json = JSON.stringify(clone);
        for (const t of titles) expect(json.includes(`"${t}"`), `${p.name} recebeu "${t}" em ${m.type}`).toBe(false);
      }
    }

    // Denúncias de ano gravadas.
    const log = await waitFor(async () => {
      try {
        return await readFile(join(dataDir, "year-reports.jsonl"), "utf8");
      } catch {
        return undefined;
      }
    }, "log de denúncias");
    const first = JSON.parse(log.split("\n")[0] as string);
    expect(first).toMatchObject({ room: code, playerId: bia.playerId, note: "teste" });
    expect(typeof first.year).toBe("number");

    // Rematch volta ao lobby.
    dj.send("rematch");
    await waitFor(() => ana.state?.phase === "lobby", "rematch");

    await Promise.all(all.map((p) => p.room.leave()));
  }, 30000);

  it("reconnectToken devolve o mesmo jogador; DJ que sai é trocado e o novo DJ recebe o som", async () => {
    const client = new Client(app.url);
    const dj = new Player("dj", await client.create(ROOM_NAME, { nickname: "DJ", avatar: "" }));
    await waitFor(() => dj.playerId, "welcome");
    const code = dj.room.roomId;
    const ana = new Player("ana", await client.joinById(code, { nickname: "Ana", avatar: "" }));
    await waitFor(() => ana.playerId && dj.state?.players.length === 2, "ana entrou");
    dj.send("start");
    await waitFor(() => dj.of("djPlay").length === 1, "primeiro djPlay");

    // Ana sai e volta com o token: mesmo id, mesmas fichas e linha do tempo.
    const before = dj.state!.players.find((p) => p.id === ana.playerId)!;
    await ana.room.leave();
    await waitFor(() => dj.state?.players.find((p) => p.id === ana.playerId)?.connected === false, "ana caiu");
    const ana2 = new Player("ana2", await client.joinById(code, { nickname: "Outra", avatar: "", reconnectToken: ana.token }));
    await waitFor(() => ana2.playerId, "welcome ana2");
    expect(ana2.playerId).toBe(ana.playerId);
    expect(ana2.token).toBe(ana.token);
    await waitFor(() => ana2.state?.players.find((p) => p.id === ana.playerId)?.connected, "ana conectada");
    const after = ana2.state!.players.find((p) => p.id === ana.playerId)!;
    expect(after.timeline).toEqual(before.timeline);
    expect(after.tokens).toBe(before.tokens);
    expect(after.nickname).toBe("Ana");

    // DJ sai: rodada pausa (sem phaseEndsAt); volta com o token e recebe o som de novo.
    await dj.room.leave();
    // Saída voluntária do DJ troca o DJ na hora (há alguém conectado).
    await waitFor(() => ana2.state?.players.find((p) => p.id === dj.playerId)?.connected === false, "dj caiu");
    expect(ana2.state?.players.find((p) => p.isDj)?.id).toBe(ana.playerId);
    await waitFor(() => ana2.of("djPlay").length >= 1, "ana virou DJ e recebeu o som");
    expect(ana2.state?.phaseEndsAt).toBeDefined();

    const dj2 = new Player("dj2", await client.joinById(code, { nickname: "DJ", avatar: "", reconnectToken: dj.token }));
    await waitFor(() => dj2.playerId === dj.playerId, "dj voltou");
    await waitFor(() => dj2.state?.players.find((p) => p.id === dj.playerId)?.connected, "dj conectado");

    // Token inválido entra como jogador novo.
    const ghost = new Player("ghost", await client.joinById(code, { nickname: "G", avatar: "", reconnectToken: "nope" }));
    await waitFor(() => ghost.playerId, "ghost");
    expect(ghost.playerId).not.toBe(dj.playerId);

    await Promise.all([ana2, dj2, ghost].map((p) => p.room.leave()));
  }, 20000);

  it("sem prévia no Deezer: sorteia outra música", async () => {
    const missing = new Set(catalog.slice(0, 30).map((s) => s.deezerId as number));
    const app2 = await startApp({ port: 0, dataDir, previews: new StaticPreviewResolver(missing), tickMs: 25, maxPreviewFailures: 100 });
    try {
      const client = new Client(app2.url);
      const dj = new Player("dj", await client.create(ROOM_NAME, { nickname: "DJ", avatar: "" }));
      const code = dj.room.roomId;
      await new Player("ana", await client.joinById(code, { nickname: "Ana", avatar: "" }));
      await waitFor(() => dj.state?.players.length === 2, "2 jogadores");
      dj.send("start");
      const cmd = await waitFor(() => dj.of("djPlay")[0], "djPlay com prévia", 8000);
      expect(cmd.previewUrl).toBeDefined();
      const id = Number(/preview\/(\d+)\.mp3$/.exec(cmd.previewUrl!)?.[1]);
      expect(missing.has(id)).toBe(false);
    } finally {
      await app2.close().catch(() => {});
    }
  }, 15000);
});

describe("DeezerPreviewResolver", () => {
  it("usa cache e trata erro do Deezer", async () => {
    let calls = 0;
    const fakeFetch = (async (url: string) => {
      calls++;
      if (url.endsWith("/track/1")) return new Response(JSON.stringify({ id: 1, preview: "https://cdn/x.mp3" }));
      if (url.endsWith("/track/2")) return new Response(JSON.stringify({ error: { code: 800 } }));
      return new Response("fora", { status: 503 });
    }) as typeof fetch;
    let now = 0;
    const r = new DeezerPreviewResolver({ fetchImpl: fakeFetch, now: () => now, cacheMs: 1000 });
    expect(await r.resolve(1)).toBe("https://cdn/x.mp3");
    expect(await r.resolve(1)).toBe("https://cdn/x.mp3");
    expect(calls).toBe(1);
    now = 2000;
    await r.resolve(1);
    expect(calls).toBe(2);
    expect(await r.resolve(2)).toBeUndefined();
    expect(await r.resolve(3)).toBeUndefined();
    await r.resolve(3);
    expect(calls).toBe(5); // 503 não entra no cache
  });
});
