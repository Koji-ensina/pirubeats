/**
 * Proteção básica de conteúdo (jogo entre amigos, tudo aparece na TV): lista curta de palavrões e ofensas graves.
 * Apelidos com essas palavras são recusados; nos slides elas viram "p***". Não é à prova de tudo, só evita o pior.
 */

const WORDS = new Set([
  "porra", "caralho", "carai", "puta", "puto", "merda", "bosta", "buceta", "xoxota", "piroca", "pau", "cuzao", "cusao", "arrombado", "arrombada",
  "fdp", "foder", "foda", "fodido", "fodida", "viado", "viadinho", "bicha", "sapatao", "otario", "babaca", "retardado", "retardada", "mongoloide",
  "nazista", "estupro", "estuprador", "pedofilo", "negrinho", "crioulo", "macaca", "vagabunda", "vagabundo", "piranha", "corno", "desgraca", "desgracado",
]);
const PHRASES = ["filho da puta", "filha da puta", "vai se foder", "vai tomar no cu", "tomar no cu", "pau no cu", "vsf", "tnc", "puta que pariu", "pqp"];

const strip = (text: string): string =>
  text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    // números e símbolos usados no lugar de letras (p0rra, m3rda, b0$ta)
    .replace(/0/g, "o")
    .replace(/[1!|]/g, "i")
    .replace(/3/g, "e")
    .replace(/[4@]/g, "a")
    .replace(/[5$]/g, "s");

export function hasBadWords(text: string): boolean {
  const plain = strip(text);
  if (PHRASES.some((p) => ` ${plain.replace(/[^a-z]+/g, " ")} `.includes(` ${p} `))) return true;
  return plain.split(/[^a-z]+/).some((w) => WORDS.has(w));
}

/** Troca as palavras impróprias por asteriscos (mantém a primeira letra). */
export function maskBadWords(text: string): string {
  return text.replace(/[\p{L}\p{N}@$!|]+/gu, (word) => (hasBadWords(word) ? word[0] + "*".repeat(Math.max(2, word.length - 1)) : word));
}
