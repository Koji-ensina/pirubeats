"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import type { DjPlayCommand, JoinOptions } from "@cronobeat/shared";
import {
  clearSession,
  createRoom,
  isMockEnabled,
  joinRoom,
  loadSessions,
  resumeRoom,
  type ConnectionSnapshot,
  type GameConnection,
} from "./connection";

const EMPTY: ConnectionSnapshot = { status: "closed", state: null, playerId: null, clockOffset: 0, lastError: null };
const noopSubscribe = () => () => {};
const ACTIVE_KEY = "cronobeat.active";

interface GameContextValue {
  /** Conexão do perfil que está na tela agora (com 1 pessoa por celular, é a única). */
  conn: GameConnection | null;
  snapshot: ConnectionSnapshot;
  /** Ids dos jogadores que moram neste celular (o primeiro é o dono do aparelho). */
  localIds: string[];
  /** Conexão do DJ, se o DJ for um dos perfis deste celular (é nela que o som chega). */
  djConn: GameConnection | null;
  busy: boolean;
  error: string | null;
  /** Último comando de som recebido (só o DJ recebe). */
  djPlay: DjPlayCommand | null;
  /** Rodada cujo som foi parado pelo servidor. */
  djStoppedRound: number | null;
  create(options: JoinOptions): Promise<string | null>;
  join(code: string, options: JoinOptions): Promise<boolean>;
  /** Tenta voltar à sala `code` com as sessões guardadas (todos os perfis do aparelho). */
  resume(code: string): Promise<boolean>;
  /** Entra na mesma sala com mais um perfil neste celular. */
  addLocal(options: JoinOptions): Promise<boolean>;
  /** Tira um perfil deste celular da sala (só vale no lobby). */
  removeLocal(playerId: string): void;
  /** Passa a tela para outro perfil deste celular. */
  switchTo(playerId: string): void;
  leave(): void;
}

const GameContext = createContext<GameContextValue | null>(null);

function friendly(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e);
  if (/full|lotad/i.test(msg)) return "Sala lotada.";
  if (/not found|invalid|inexist|no room/i.test(msg)) return "Não achei essa sala. Confira o código.";
  return "Não consegui conectar ao servidor. Se ninguém jogou nos últimos 15 minutos, ele pode estar acordando: espere uns 30 segundos e tente de novo.";
}

export function GameProvider({ children }: { children: ReactNode }) {
  const [conns, setConns] = useState<GameConnection[]>([]);
  const [activeIdx, setActiveIdx] = useState(0);
  const [, setTick] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const resuming = useRef<Promise<boolean> | null>(null);
  const [djPlay, setDjPlay] = useState<DjPlayCommand | null>(null);
  const [djStoppedRound, setDjStoppedRound] = useState<number | null>(null);

  const conn = conns[Math.min(activeIdx, conns.length - 1)] ?? null;

  useEffect(() => {
    isMockEnabled(); // grava ?mock=1 na sessão da aba
  }, []);

  // O som pode chegar em qualquer perfil deste celular (o que for DJ); ouvimos todos.
  // Qualquer mudança em qualquer conexão também refaz a lista de perfis locais.
  useEffect(() => {
    const offs = conns.map((c) => {
      const offPlay = c.on("djPlay", (cmd) => {
        setDjPlay(cmd);
        setDjStoppedRound(null);
      });
      const offStop = c.on("djStop", (m) => setDjStoppedRound(m.round));
      const offSub = c.subscribe(() => setTick((n) => n + 1));
      return () => {
        offPlay();
        offStop();
        offSub();
      };
    });
    return () => offs.forEach((f) => f());
  }, [conns]);

  const snapshot = useSyncExternalStore(
    conn ? conn.subscribe : noopSubscribe,
    conn ? conn.getSnapshot : () => EMPTY,
    () => EMPTY,
  );

  const localIds = conns.map((c) => c.getSnapshot().playerId).filter((id): id is string => id !== null);
  const djId = conn?.getSnapshot().state?.players.find((p) => p.isDj)?.id ?? null;
  const djConn = djId ? (conns.find((c) => c.getSnapshot().playerId === djId) ?? null) : null;

  /** Troca TODAS as conexões por esta (criar sala / entrar como primeiro perfil). */
  const adopt = useCallback((list: GameConnection[]) => {
    setConns((old) => {
      for (const o of old) if (!list.includes(o)) o.leave();
      return list;
    });
    setActiveIdx(0);
    setDjPlay(null);
    setDjStoppedRound(null);
  }, []);

  const create = useCallback(
    async (options: JoinOptions) => {
      setBusy(true);
      setError(null);
      try {
        const c = await createRoom(options);
        adopt([c]);
        // o código chega com o primeiro estado
        const code = await new Promise<string>((resolve) => {
          const check = () => {
            const s = c.getSnapshot().state;
            if (s) resolve(s.code);
          };
          c.subscribe(check);
          check();
        });
        return code;
      } catch (e) {
        setError(friendly(e));
        return null;
      } finally {
        setBusy(false);
      }
    },
    [adopt],
  );

  const join = useCallback(
    async (code: string, options: JoinOptions) => {
      setBusy(true);
      setError(null);
      try {
        adopt([await joinRoom(code, options)]);
        return true;
      } catch (e) {
        setError(friendly(e));
        return false;
      } finally {
        setBusy(false);
      }
    },
    [adopt],
  );

  const resume = useCallback(
    (code: string) => {
      if (resuming.current) return resuming.current;
      const saved = loadSessions().filter((s) => s.code.toUpperCase() === code.toUpperCase());
      if (saved.length === 0) return Promise.resolve(false);
      setBusy(true);
      const p = Promise.all(saved.map((s) => resumeRoom(s).catch(() => null)))
        .then((results) => {
          const list = results.filter((c): c is GameConnection => c !== null);
          if (list.length === 0) return false;
          adopt(list);
          try {
            const last = window.sessionStorage.getItem(ACTIVE_KEY);
            const i = saved.filter((_, k) => results[k]).findIndex((s) => s.playerId === last);
            if (i > 0) setActiveIdx(i);
          } catch {
            /* sem sessionStorage: começa no primeiro perfil */
          }
          return true;
        })
        .catch(() => false)
        .finally(() => {
          setBusy(false);
          resuming.current = null;
        });
      resuming.current = p;
      return p;
    },
    [adopt],
  );

  const addLocal = useCallback(
    async (options: JoinOptions) => {
      const code = conn?.getSnapshot().state?.code;
      if (!code) return false;
      setBusy(true);
      setError(null);
      try {
        const c = await joinRoom(code, options);
        setConns((old) => [...old, c]);
        return true;
      } catch (e) {
        setError(friendly(e));
        return false;
      } finally {
        setBusy(false);
      }
    },
    [conn],
  );

  const removeLocal = useCallback(
    (playerId: string) => {
      const target = conns.find((c) => c.getSnapshot().playerId === playerId);
      if (!target || conns.length <= 1) return;
      const keepActive = conn && conn !== target ? conn : null;
      target.leave();
      const rest = conns.filter((c) => c !== target);
      setConns(rest);
      setActiveIdx(Math.max(0, keepActive ? rest.indexOf(keepActive) : 0));
    },
    [conns, conn],
  );

  const switchTo = useCallback(
    (playerId: string) => {
      const i = conns.findIndex((c) => c.getSnapshot().playerId === playerId);
      if (i < 0) return;
      setActiveIdx(i);
      try {
        window.sessionStorage.setItem(ACTIVE_KEY, playerId);
      } catch {
        /* ignorado */
      }
    },
    [conns],
  );

  const leave = useCallback(() => {
    for (const c of conns) c.leave();
    clearSession();
    setConns([]);
    setActiveIdx(0);
  }, [conns]);

  const value = useMemo<GameContextValue>(
    () => ({
      conn, snapshot, localIds: localIds, djConn, busy, error, djPlay, djStoppedRound,
      create, join, resume, addLocal, removeLocal, switchTo, leave,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [conn, snapshot, localIds.join(","), djConn, busy, error, djPlay, djStoppedRound, create, join, resume, addLocal, removeLocal, switchTo, leave],
  );
  return <GameContext.Provider value={value}>{children}</GameContext.Provider>;
}

export function useGame(): GameContextValue {
  const v = useContext(GameContext);
  if (!v) throw new Error("useGame fora do GameProvider");
  return v;
}
