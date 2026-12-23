import Link from "next/link";
import { LivingRoom } from "@/components/improvisa/LivingRoom";
import { WakeServer } from "@/components/improvisa/WakeServer";

export default function ImprovisaHome() {
  return (
    <main className="imp-wrap">
      <WakeServer />
      <header className="imp-hero">
        <h1 className="imp-logo">
          Impro<span>visa</span>
        </h1>
        <p className="imp-tag">A apresentação surpresa: um apresenta slides que nunca viu, e a plateia faz a festa.</p>
      </header>

      <div className="imp-stage">
        <LivingRoom />
      </div>

      <div className="imp-cta">
        <Link href="/improvisa/jogar" className="imp-btn imp-btn-play">
          ▶ JOGAR
        </Link>
        <p className="imp-hint">Passe o mouse (ou toque) nas pessoas da sala 😉</p>
        <Link href="/improvisa/exemplos" className="imp-hint">
          Ver exemplos de apresentações →
        </Link>
      </div>

      <ol className="imp-steps">
        <li className="imp-step">
          <b>Abram a sala na TV</b>
          Alguém abre o site na TV e todo mundo entra pelo celular, lendo o QR code.
        </li>
        <li className="imp-step">
          <b>Criem os slides em segredo</b>
          Cada amigo continua a história do anterior. Ela começa em aracnídeos e termina… em Homem-Aranha.
        </li>
        <li className="imp-step">
          <b>Improvisem ao vivo</b>
          Quem apresenta descobre os slides na hora. A plateia manda mensagem, reage e pode pular slide, como numa live.
        </li>
      </ol>
    </main>
  );
}
