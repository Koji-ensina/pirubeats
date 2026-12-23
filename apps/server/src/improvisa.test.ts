import "./ipcGuard.test-setup.js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client, type Room } from "@colyseus/sdk";
import { IMPROVISA_ROOM, type PublicRoomState, type ServerMessages } from "@cronobeat/improvisa";
import { startApp, type RunningApp } from "./app.js";
import { StaticPreviewResolver } from "./preview.js";

class Seat {
  state: PublicRoomState | undefined;
  token = "";
  playerId = "";
  constructor(public room: Room) {
    room.onMessage("state", (m: ServerMessages["state"]) => (this.state = m.state));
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
  app = await startApp({ port: 0, dataDir, previews: new StaticPreviewResolver(), tickMs: 25 });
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
