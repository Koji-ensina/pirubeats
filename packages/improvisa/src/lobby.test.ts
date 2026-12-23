import { describe, expect, it } from "vitest";
import { addPlayer, cleanNickname, createRoomState, missingPlayers, removePlayer, setPlayerConnected, setTvConnected } from "./lobby";

const join = (state: ReturnType<typeof createRoomState>, id: string, nickname: string) => {
  const r = addPlayer(state, { id, nickname, avatar: "🦊" });
  if (!r.ok) throw new Error(r.code);
  return r.state;
};

describe("lobby", () => {
  it("começa vazio, no modo rolê e na fase lobby", () => {
    const s = createRoomState("ABCD");
    expect(s).toMatchObject({ code: "ABCD", mode: "role", phase: "lobby", players: [], tvConnected: false });
  });

  it("limpa apelidos", () => {
    expect(cleanNickname("  Ana   Maria \n")).toBe("Ana Maria");
    expect(cleanNickname("x".repeat(40))).toHaveLength(16);
    expect(cleanNickname(42)).toBe("");
  });

  it("adiciona jogadores sem alterar o estado original", () => {
    const s0 = createRoomState("ABCD");
    const s1 = join(s0, "a", "Ana");
    expect(s0.players).toHaveLength(0);
    expect(s1.players).toEqual([{ id: "a", nickname: "Ana", avatar: "🦊", connected: true }]);
  });

  it("recusa apelido vazio e repetido (sem diferenciar maiúsculas)", () => {
    const s = join(createRoomState("ABCD"), "a", "Ana");
    expect(addPlayer(s, { id: "b", nickname: "  ", avatar: "" })).toMatchObject({ ok: false, code: "nickname_invalid" });
    expect(addPlayer(s, { id: "b", nickname: "ANA", avatar: "" })).toMatchObject({ ok: false, code: "nickname_taken" });
  });

  it("recusa quando a sala está cheia", () => {
    let s = createRoomState("ABCD");
    for (let i = 0; i < s.maxPlayers; i++) s = join(s, `p${i}`, `Jogador ${i}`);
    expect(addPlayer(s, { id: "x", nickname: "Extra", avatar: "" })).toMatchObject({ ok: false, code: "room_full" });
  });

  it("marca conexão e remove jogadores", () => {
    let s = join(createRoomState("ABCD"), "a", "Ana");
    s = join(s, "b", "Beto");
    s = setPlayerConnected(s, "a", false);
    expect(s.players[0]?.connected).toBe(false);
    s = removePlayer(s, "a");
    expect(s.players.map((p) => p.id)).toEqual(["b"]);
    expect(removePlayer(s, "zzz")).toBe(s);
  });

  it("avisa quantos jogadores faltam, contando só quem está conectado", () => {
    let s = createRoomState("ABCD");
    expect(missingPlayers(s)).toBe(3);
    s = join(join(s, "a", "Ana"), "b", "Beto");
    expect(missingPlayers(s)).toBe(1);
    s = setPlayerConnected(s, "b", false);
    expect(missingPlayers(s)).toBe(2);
  });

  it("guarda se a TV está conectada", () => {
    const s = createRoomState("ABCD");
    expect(setTvConnected(s, true).tvConnected).toBe(true);
    expect(setTvConnected(s, false)).toBe(s);
  });
});
