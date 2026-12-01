"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { DjPlayCommand } from "@cronobeat/shared";
import { getSharedAudio } from "@/lib/audio";
import { useGame } from "@/lib/GameProvider";
import { useWakeLock } from "@/lib/wakeLock";

/* ---- tipos mínimos da YouTube IFrame Player API ---- */
interface YTPlayer {
  loadVideoById(o: { videoId: string; startSeconds?: number }): void;
  seekTo(s: number, allowSeekAhead: boolean): void;
  playVideo(): void;
  stopVideo(): void;
  getPlayerState(): number;
  destroy(): void;
}
interface YTNamespace {
  Player: new (
    el: HTMLElement,
    opts: {
      width: string | number;
      height: string | number;
      videoId: string;
      playerVars: Record<string, string | number>;
      events: {
        onReady?: () => void;
        onStateChange?: (e: { data: number }) => void;
        onError?: (e: { data: number }) => void;
      };
    },
  ) => YTPlayer;
}
declare global {
  interface Window {
    YT?: YTNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let ytLoading: Promise<YTNamespace> | null = null;
function loadYouTubeApi(): Promise<YTNamespace> {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (ytLoading) return ytLoading;
  ytLoading = new Promise<YTNamespace>((resolve, reject) => {
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      prev?.();
      if (window.YT) resolve(window.YT);
    };
    const s = document.createElement("script");
    s.src = "https://www.youtube.com/iframe_api";
    s.async = true;
    s.onerror = () => {
      ytLoading = null;
      reject(new Error("youtube_api"));
    };
    document.head.appendChild(s);
    setTimeout(() => {
      if (!window.YT?.Player) {
        ytLoading = null;
        reject(new Error("youtube_api_timeout"));
      }
    }, 12000);
  });
  return ytLoading;
}

const MAX_AUTO_SKIPS = 2;

type Status = "idle" | "loading" | "playing" | "paused" | "blocked" | "broken";
type PlayCmd = DjPlayCommand;

/**
 * Painel do DJ: toca a música da rodada neste celular.
 * - YouTube: player VISÍVEL (>= 200x200, nada por cima) começando em startSeconds.
 * - Deezer: <audio> com a prévia e nada da música na tela.
 */
export function DjPanel({ active }: { active: boolean }) {
  const { djConn: conn, djPlay, djStoppedRound } = useGame();
  const cmd = djPlay as PlayCmd | null;
  const stopped = cmd !== null && djStoppedRound === cmd.round;
  const [status, setStatus] = useState<Status>("idle");
  const [note, setNote] = useState<string | null>(null);
  const [apiFailed, setApiFailed] = useState(false);
  const host = useRef<HTMLDivElement>(null);
  const player = useRef<YTPlayer | null>(null);
  const altTried = useRef<PlayCmd | null>(null);
  const brokenSent = useRef<PlayCmd | null>(null);
  /** Pulos automáticos por rodada: se a internet do DJ cair, não queimamos o baralho inteiro. */
  const autoSkips = useRef<{ round: number; count: number }>({ round: -1, count: 0 });
  const cmdRef = useRef<PlayCmd | null>(null);
  useEffect(() => {
    cmdRef.current = cmd;
  }, [cmd]);

  useWakeLock(active);

  const report = useCallback(
    (s: "playing" | "paused" | "blocked" | "error") => conn?.send("playback", { status: s }),
    [conn],
  );

  const markBroken = useCallback(
    (reason: string) => {
      const c = cmdRef.current;
      if (!c) return;
      setStatus("broken");
      report("error");
      if (brokenSent.current === c) return;
      brokenSent.current = c;
      if (autoSkips.current.round !== c.round) autoSkips.current = { round: c.round, count: 0 };
      if (autoSkips.current.count >= MAX_AUTO_SKIPS) {
        setNote("Várias músicas seguidas não tocaram. Confira a internet e toque em “Música quebrada” para tentar outra.");
        return;
      }
      autoSkips.current.count += 1;
      setNote("Essa música não tocou. Sorteando outra…");
      setTimeout(() => conn?.send("skipBroken", { reason }), 1200);
    },
    [conn, report],
  );

  /* ---------- tocar quando chega um djPlay ---------- */
  useEffect(() => {
    if (!cmd || !active) return;
    let cancelled = false;
    setNote(null);
    setApiFailed(false);
    altTried.current = null;
    setStatus("loading");

    const audio = getSharedAudio();
    audio.pause();

    if (cmd.source === "deezer") {
      if (!cmd.previewUrl) {
        markBroken("sem_previa");
        return;
      }
      audio.src = cmd.previewUrl;
      audio.currentTime = 0;
      audio.onended = () => setStatus("paused");
      audio.onpause = () => {
        if (!audio.ended && !cancelled) setStatus((s) => (s === "playing" ? "paused" : s));
      };
      audio.onerror = () => markBroken("previa_com_erro");
      audio.play().then(
        () => {
          if (cancelled) return;
          setStatus("playing");
          report("playing");
        },
        () => {
          if (cancelled) return;
          setStatus("blocked");
          report("blocked");
        },
      );
      return () => {
        cancelled = true;
        audio.onended = audio.onpause = audio.onerror = null;
      };
    }

    // YouTube
    if (!cmd.youtubeId) {
      markBroken("sem_video");
      return;
    }
    const videoId = cmd.youtubeId;
    const start = cmd.startSeconds ?? 0;
    let blockedTimer: ReturnType<typeof setTimeout> | undefined;
    const armBlockedCheck = () => {
      clearTimeout(blockedTimer);
      blockedTimer = setTimeout(() => {
        if (cancelled) return;
        const st = player.current?.getPlayerState();
        if (st !== 1 && st !== 3) {
          setStatus((s) => (s === "playing" ? s : "blocked"));
          report("blocked");
        }
      }, 3500);
    };
    const onError = (code: number) => {
      if (cancelled) return;
      const c = cmdRef.current;
      if (c?.youtubeAltId && altTried.current !== c) {
        altTried.current = c;
        setNote("Vídeo bloqueado, tentando a versão alternativa…");
        player.current?.loadVideoById({ videoId: c.youtubeAltId, startSeconds: start });
        armBlockedCheck();
        return;
      }
      markBroken(`youtube_${code}`);
    };

    void loadYouTubeApi().then(
      (YT) => {
        if (cancelled || !host.current) return;
        if (player.current) {
          player.current.loadVideoById({ videoId, startSeconds: start });
          armBlockedCheck();
          return;
        }
        const el = document.createElement("div");
        host.current.appendChild(el);
        player.current = new YT.Player(el, {
          width: "100%",
          height: "100%",
          videoId,
          playerVars: { start, autoplay: 1, playsinline: 1, rel: 0, controls: 1, fs: 0, origin: window.location.origin },
          events: {
            onReady: () => armBlockedCheck(),
            onStateChange: (e) => {
              if (e.data === 1) {
                clearTimeout(blockedTimer);
                setStatus("playing");
                setNote(null);
                report("playing");
              } else if (e.data === 2) {
                setStatus("paused");
                report("paused");
              } else if (e.data === 0) {
                setStatus("paused");
              }
            },
            onError: (e) => onError(e.data),
          },
        });
      },
      () => {
        if (cancelled) return;
        setApiFailed(true);
        markBroken("youtube_api");
      },
    );
    return () => {
      cancelled = true;
      clearTimeout(blockedTimer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [djPlay, active]);

  /* ---------- parar quando o servidor manda djStop ---------- */
  useEffect(() => {
    if (!stopped) return;
    getSharedAudio().pause();
    try {
      player.current?.stopVideo();
    } catch {
      /* player ainda carregando */
    }
    setStatus("idle");
    setNote(null);
  }, [stopped]);

  // destrói o player ao sair da partida
  useEffect(() => {
    if (active) return;
    getSharedAudio().pause();
    try {
      player.current?.destroy();
    } catch {
      /* ignorado */
    }
    player.current = null;
  }, [active]);

  const replay = () => {
    if (!cmd) return;
    setNote(null);
    if (cmd.source === "deezer") {
      const a = getSharedAudio();
      a.currentTime = 0;
      a.play().then(
        () => {
          setStatus("playing");
          report("playing");
        },
        () => {
          setStatus("blocked");
          report("blocked");
        },
      );
    } else {
      player.current?.seekTo(cmd.startSeconds ?? 0, true);
      player.current?.playVideo();
    }
  };

  const unblock = () => replay();

  if (!active || !cmd) return null;
  const isYt = cmd.source === "youtube";
  const showPlayer = isYt && !stopped;

  return (
    <section className={`dj-panel ${isYt ? "" : "dj-compact"}`} aria-label="Painel do DJ">
      <div className="dj-head">
        <span className="chip chip-dj">DJ</span>
        <span className="dj-state" role="status" aria-live="polite">
          {stopped ? "Som parado" : status === "playing" ? "Tocando…" : status === "loading" ? "Carregando…" : status === "blocked" ? "Som bloqueado" : status === "broken" ? "Música quebrada" : status === "paused" ? "Pausado" : ""}
        </span>
      </div>

      {/* O player fica sempre fora de qualquer sobreposição, com no mínimo 200 px de altura. */}
      <div className={`yt-wrap ${showPlayer ? "" : "yt-hidden"}`} ref={host} aria-hidden={!showPlayer} />

      {isYt && cmd.nowPlaying && !stopped && (
        <p className="now-playing">
          <span className="muted small">Tocando agora (só você vê)</span>
          <b>{cmd.nowPlaying.title}</b> — {cmd.nowPlaying.artist}
        </p>
      )}

      {!isYt && !stopped && (
        <div className="dj-audio" aria-hidden={status !== "playing"}>
          <span className={`eq ${status === "playing" ? "eq-on" : ""}`} aria-hidden="true">
            <i /><i /><i /><i /><i />
          </span>
        </div>
      )}

      {status === "blocked" && !stopped && (
        <button className="btn btn-primary btn-lg" onClick={unblock}>
          🔊 Toque para ouvir
        </button>
      )}
      {apiFailed && <p className="alert">Não consegui carregar o player do YouTube (sem internet?).</p>}
      {note && (
        <p className="muted small" role="status">
          {note}
        </p>
      )}

      {!stopped && (
        <div className="row dj-btns">
          <button className="btn btn-ghost grow" onClick={replay}>
            ↺ Tocar de novo
          </button>
          <button className="btn btn-ghost grow" onClick={() => conn?.send("skipBroken", { reason: "dj_pulou" })}>
            ⏭ Música quebrada
          </button>
        </div>
      )}
    </section>
  );
}
