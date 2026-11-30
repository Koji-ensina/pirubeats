"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { getImportApi, type ImportedSong, type ImportJob } from "@/lib/importApi";
import { useGame } from "@/lib/GameProvider";

export function ImportScreen() {
  const router = useRouter();
  const { conn } = useGame();
  const api = useMemo(() => getImportApi(), []);
  const [source, setSource] = useState("");
  const [job, setJob] = useState<ImportJob | null>(null);
  const [songs, setSongs] = useState<ImportedSong[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [room, setRoom] = useState<string | null>(null);
  const poll = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setRoom(new URLSearchParams(window.location.search).get("sala"));
    return () => {
      if (poll.current) clearTimeout(poll.current);
    };
  }, []);

  const watch = (id: string) => {
    const step = async () => {
      try {
        const j = await api.get(id);
        setJob(j);
        if (j.status === "done") setSongs(j.songs);
        else if (j.status === "error") setError(j.error ?? "Não consegui importar essa playlist.");
        else poll.current = setTimeout(step, 700);
      } catch {
        setError("Perdi a conexão com o importador.");
      }
    };
    void step();
  };

  const start = async () => {
    setError(null);
    setSongs([]);
    setJob(null);
    try {
      const { id } = await api.start(source.trim());
      setJob({ id, status: "running", progress: 0, total: 0, done: 0, songs: [] });
      watch(id);
    } catch (e) {
      setError(
        e instanceof Error && e.message === "busy"
          ? "Já tem uma playlist sendo importada. Espere um pouco e tente de novo."
          : "Não consegui falar com o importador. Tente de novo em alguns segundos.",
      );
    }
  };

  const setYear = (id: string, year: number) => setSongs((list) => list.map((s) => (s.id === id ? { ...s, year, yearFlag: undefined } : s)));
  const doubtful = songs.filter((s) => s.yearFlag).length;
  const maxYear = new Date().getFullYear();
  const invalidYears = songs.filter((s) => !Number.isInteger(s.year) || s.year < 1900 || s.year > maxYear).length;
  const unmatched = job?.status === "done" ? (job.unmatched ?? []) : [];

  const save = async () => {
    if (!job) return;
    setSaving(true);
    try {
      const { deckId } = await api.save(job.deckId ?? job.id, songs);
      if (room && conn) {
        conn.send("configure", { deckId });
        router.push(`/s/${room}`);
      } else {
        router.push("/");
      }
    } catch {
      setError("Não consegui salvar o baralho.");
    } finally {
      setSaving(false);
    }
  };

  const running = job?.status === "running";
  const pct = Math.round((job?.progress ?? 0) * 100);

  return (
    <main className="screen stack-lg">
      <Link href={room ? `/s/${room}` : "/"} className="back">
        ← Voltar
      </Link>
      <header>
        <p className="eyebrow">Sua playlist</p>
        <h1 className="h1">Importar playlist</h1>
        <p className="muted">Cole o link de uma playlist do Deezer ou do YouTube, ou uma lista com uma música por linha (Artista - Título). Playlist do Spotify ou da Apple Music: converta para o Deezer (TuneMyMusic, Soundiiz) ou cole a lista de músicas.</p>
      </header>

      <label className="field">
        <span className="field-label">Link ou lista</span>
        <textarea className="input textarea" rows={5} value={source} onChange={(e) => setSource(e.target.value)} placeholder={"https://www.deezer.com/playlist/…\nou\nDjavan - Oceano\nTim Maia - Do Leme ao Pontal"} disabled={running} />
      </label>
      <button className="btn btn-primary btn-lg" disabled={!source.trim() || running} onClick={() => void start()}>
        {running ? "Importando…" : "Importar"}
      </button>

      {error && (
        <p className="alert" role="alert">
          {error}
        </p>
      )}

      {job && (
        <section aria-label="Progresso">
          <div className="progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label="Progresso da importação">
            <span style={{ width: `${pct}%` }} />
          </div>
          <p className="muted small">{running ? `Procurando os anos… ${job.done}/${job.total || "?"}` : `${songs.length} músicas importadas`}</p>
        </section>
      )}

      {songs.length > 0 && (
        <section className="stack" aria-label="Músicas importadas">
          <h2 className="h2">Confira os anos</h2>
          {unmatched.length > 0 && (
            <details className="muted small">
              <summary>
                {unmatched.length === 1 ? "1 música não foi encontrada no Deezer e ficou de fora" : `${unmatched.length} músicas não foram encontradas no Deezer e ficaram de fora`}
              </summary>
              <ul>
                {unmatched.map((u) => (
                  <li key={u}>{u}</li>
                ))}
              </ul>
            </details>
          )}
          {doubtful > 0 && (
            <p className="alert alert-warn" role="status">
              ⚠️ {doubtful} {doubtful === 1 ? "música com ano duvidoso" : "músicas com anos duvidosos"}. Vale conferir.
            </p>
          )}
          <ul className="song-list">
            {songs.map((s) => (
              <li key={s.id} className={`song ${s.yearFlag ? "song-flag" : ""}`}>
                <div className="song-info">
                  <b>{s.title}</b>
                  <span className="muted small">{s.artist}</span>
                  {s.yearFlag && <span className="flag small">⚠️ {s.yearFlag}</span>}
                </div>
                <label className="song-year">
                  <span className="sr-only">Ano de {s.title}</span>
                  <input className="input" type="number" inputMode="numeric" min={1900} max={new Date().getFullYear()} value={s.year} onChange={(e) => setYear(s.id, Number(e.target.value))} />
                </label>
              </li>
            ))}
          </ul>
          <div className="sticky-actions">
            <button className="btn btn-primary btn-lg" disabled={saving || invalidYears > 0} onClick={() => void save()}>
              {saving ? "Salvando…" : invalidYears > 0 ? `Confira ${invalidYears === 1 ? "1 ano" : `${invalidYears} anos`}` : "Salvar baralho"}
            </button>
          </div>
        </section>
      )}
    </main>
  );
}
