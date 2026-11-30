/**
 * Normalização de textos (títulos, nomes de artistas, palpites).
 * Funções puras, sem dependências.
 */

/** Remove marcas diacríticas: "Evidências" -> "Evidencias". */
function stripMarks(s: string): string {
  return s.normalize("NFD").replace(/\p{M}/gu, "");
}

/** Grupo entre parênteses ou colchetes, sem aninhamento (o laço externo trata os aninhados). */
const BRACKET_GROUP = /\([^()]*\)|\[[^[\]]*\]/g;

/**
 * Forma canônica para comparar textos.
 * - minúsculas, sem acentos; "&" vira "e";
 * - remove conteúdo entre parênteses/colchetes, "feat./ft./part." até o fim,
 *   e sufixos " - Remaster...", " - Ao Vivo", " - Live...";
 * - apóstrofos somem ("don't" -> "dont"); outra pontuação vira espaço;
 * - espaços colapsados e aparados.
 *
 * Exemplo: normalize("Chitãozinho & Xororó (Ao Vivo)") === "chitaozinho e xororo".
 */
export function normalize(s: string): string {
  let t = stripMarks(s.toLowerCase()).replace(/&/g, " e ");

  // Remove grupos de dentro para fora, até não sobrar nenhum.
  let previous: string;
  do {
    previous = t;
    t = t.replace(BRACKET_GROUP, " ");
  } while (t !== previous);

  // "feat.", "ft.", "featuring" (com ou sem ponto) e "part." até o fim da string.
  t = t.replace(/(?:^|\s)(?:feat|featuring|ft)(?:\.|\s).*$/, "");
  t = t.replace(/(?:^|\s)part\..*$/, "");
  // "participação especial" (já sem acento), com ou sem "com" antes.
  t = t.replace(/(?:^|\s)(?:com\s+)?participacao especial.*$/, "");

  // Sufixos de versão: " - Remaster...", " - Ao Vivo", " - Live...".
  t = t.replace(/\s[-–—]\s*(?:remaster|ao vivo|live\b).*$/, "");

  // Apóstrofos somem; demais pontuação vira espaço (letras e números ficam).
  t = t.replace(/['’`´]/g, "").replace(/[^\p{L}\p{N}\s]/gu, " ");

  return t.replace(/\s+/g, " ").trim();
}
