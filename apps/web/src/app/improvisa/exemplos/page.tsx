import Link from "next/link";
import { GENRES } from "@cronobeat/improvisa";

export const metadata = { title: "Exemplos — Improvisa" };

/** Galeria: cada gênero, seus temas e as apresentações de exemplo (a história começa num assunto e vira em outro). */
export default function Examples() {
  return (
    <main className="imp-wrap">
      <Link href="/improvisa" className="imp-back">
        ← Início
      </Link>
      <header className="imp-hero">
        <h1 className="imp-logo">Exemplos</h1>
        <p className="imp-tag">Veja como uma história começa num assunto e vira em outro, slide a slide.</p>
      </header>

      {GENRES.map((g) => (
        <section key={g.id} className="imp-gallery-genre" aria-labelledby={`g-${g.id}`}>
          <header>
            <h2 id={`g-${g.id}`}>
              {g.emoji} {g.name}
            </h2>
            <span className="imp-hint">{g.blurb}</span>
          </header>
          {g.stories.map((s) => (
            <article key={s.id} className="imp-story">
              <h3>{s.title}</h3>
              <p className="imp-story-twist">🌀 {s.twist}</p>
              <ol className="imp-strip" aria-label={`Slides de ${s.title}`}>
                {s.slides.map((sl, i) => (
                  <li key={i} className="imp-mini">
                    <span className="imp-mini-emoji" aria-hidden="true">
                      {sl.emoji}
                    </span>
                    <b>{sl.title}</b>
                    {sl.caption && <span>{sl.caption}</span>}
                  </li>
                ))}
              </ol>
            </article>
          ))}
          <details>
            <summary className="imp-hint">Temas deste gênero ({g.themes.length})</summary>
            <ul className="imp-chips" style={{ marginTop: 8 }}>
              {g.themes.map((t) => (
                <li key={t} className="imp-chip">
                  {t}
                </li>
              ))}
            </ul>
          </details>
        </section>
      ))}
    </main>
  );
}
