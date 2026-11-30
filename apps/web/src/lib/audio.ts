/**
 * Áudio do celular do DJ. O toque em "Começar" precisa destravar o som: tocamos um áudio
 * silencioso num <audio> compartilhado e o reaproveitamos depois para as prévias do Deezer.
 */
let shared: HTMLAudioElement | null = null;

// WAV mudo de ~0,1 s
const SILENT =
  "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=";

export function getSharedAudio(): HTMLAudioElement {
  if (!shared) {
    shared = new Audio();
    shared.preload = "auto";
    shared.setAttribute("playsinline", "");
  }
  return shared;
}

/** Chamar DENTRO de um toque do usuário. */
export function unlockAudio(): void {
  try {
    const a = getSharedAudio();
    a.src = SILENT;
    void a.play().catch(() => {});
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (Ctx) {
      const ctx = new Ctx();
      void ctx.resume().catch(() => {});
    }
  } catch {
    /* sem áudio: o painel do DJ mostra "toque para ouvir" */
  }
}
