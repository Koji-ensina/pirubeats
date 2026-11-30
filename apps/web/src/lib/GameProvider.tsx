"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import type { DjPlayCommand, JoinOptions } from "@cronobeat/shared";
import {
  clearSession,
  createRoom,
  isMockEnabled,
  joinRoom,
  loadSession,
  resumeRoom,
  type ConnectionSnapshot,
  type GameConnection,
} from "./connection";

const EMPTY: ConnectionSnapshot = { status: "closed", state: null, playerId: null, clockOffset: 0, lastError: null };
const noopSubscribe = () => () => {};

interface GameContextValue {
  conn: GameConnection | null;
  snapshot: ConnectionSnapshot;
  busy: boolean;
  error: string | null;
  /** Último comando de som recebido (só o DJ recebe). */
  djPlay: DjPlayCommand | null;
  /** Rodada cujo som foi parado pelo servidor. */
  djStoppedRound: number | null;
  create(options: JoinOptions): Promise<string | null>;
  join(code: string, options: JoinOptions): Promise<boolean>;
  /** Tenta voltar à sala `code` com a sessão guardada. */
  resume(code: string): Promise<boolean>;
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
  const [conn, setConn] = useState<GameConnection | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const resuming = useRef<Promise<boolean> | null>(null);
  const [djPlay, setDjPlay] = useState<DjPlayCommand | null>(null);
  const [djStoppedRound, setDjStoppedRound] = useState<number | null>(null);

  useEffect(() => {
    isMockEnabled(); // grava ?mock=1 na sessão da aba
  }, []);

  useEffect(() => {
    if (!conn) return;
    setDjPlay(null);
    setDjStoppedRound(null);
    const offPlay = conn.on("djPlay", (cmd) => {
      setDjPlay(cmd);
      setDjStoppedRound(null);
    });
    const offStop = conn.on("djStop", (m) => setDjStoppedRound(m.round));
    return () => {
      offPlay();
      offStop();
    };
  }, [conn]);

  const snapshot = useSyncExternalStore(
    conn ? conn.subscribe : noopSubscribe,
    conn ? conn.getSnapshot : () => EMPTY,
    () => EMPTY,
  );

  const adopt = useCallback((c: GameConnection) => {
    setConn((old) => {
      if (old && old !== c) old.leave();
      return c;
    });
  }, []);

  const create = useCallback(
    async (options: JoinOptions) => {
      setBusy(true);
      setError(null);
      try {
        const c = await createRoom(options);
        adopt(c);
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
        adopt(await joinRoom(code, options));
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
      const saved = loadSession();
      if (!saved || saved.code.toUpperCase() !== code.toUpperCase()) return Promise.resolve(false);
      setBusy(true);
      const p = resumeRoom(saved)
        .then((c) => {
          if (!c) return false;
          adopt(c);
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

  const leave = useCallback(() => {
    conn?.leave();
    clearSession();
    setConn(null);
  }, [conn]);

  const value = useMemo<GameContextValue>(
    () => ({ conn, snapshot, busy, error, djPlay, djStoppedRound, create, join, resume, leave }),
    [conn, snapshot, busy, error, djPlay, djStoppedRound, create, join, resume, leave],
  );
  return <GameContext.Provider value={value}>{children}</GameContext.Provider>;
}

export function useGame(): GameContextValue {
  const v = useContext(GameContext);
  if (!v) throw new Error("useGame fora do GameProvider");
  return v;
}
