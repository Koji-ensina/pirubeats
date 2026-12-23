import Link from "next/link";
import { JoinForm } from "@/components/improvisa/JoinForm";
import { WakeServer } from "@/components/improvisa/WakeServer";

/** Endereço curto para o celular: o que a TV mostra para quem não consegue ler o QR code. */
export default function Enter() {
  return (
    <main className="imp-wrap imp-narrow">
      <WakeServer />
      <Link href="/improvisa" className="imp-back">
        ← Início
      </Link>
      <h1 className="imp-logo">Entrar na sala</h1>
      <p className="imp-tag">Digite o código de 4 letras que está na TV.</p>
      <JoinForm />
    </main>
  );
}
