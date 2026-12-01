// Guarda o palpite bônus enviado na rodada, para a tela de revelação saber
// se a pessoa palpitou (a tela da rodada é desmontada na revelação).
let sent: { round: number; artist: string; title: string } | null = null;

export function rememberGuess(round: number, artist: string, title: string): void {
  sent = { round, artist, title };
}

export function recallGuess(round: number): { artist: string; title: string } | null {
  return sent && sent.round === round ? sent : null;
}
