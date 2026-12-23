import Link from "next/link";

export default function ChooseMode() {
  return (
    <main className="imp-wrap">
      <Link href="/improvisa" className="imp-back">
        ← Início
      </Link>
      <header className="imp-hero">
        <h1 className="imp-logo">Como vocês vão jogar?</h1>
      </header>
      <div className="imp-modes">
        <Link href="/improvisa/jogar/role" className="imp-mode">
          <span className="imp-mode-emoji" aria-hidden="true">
            🎉
          </span>
          <span className="imp-mode-name">No rolê</span>
          <span className="imp-mode-desc">Todo mundo na mesma sala. A apresentação passa na TV e cada um joga pelo celular.</span>
        </Link>
        <div className="imp-mode imp-mode-off" aria-disabled="true">
          <span className="imp-soon">em breve</span>
          <span className="imp-mode-emoji" aria-hidden="true">
            🏠
          </span>
          <span className="imp-mode-name">Em casa</span>
          <span className="imp-mode-desc">Cada um na sua casa, jogando online, com câmera.</span>
        </div>
      </div>
    </main>
  );
}
