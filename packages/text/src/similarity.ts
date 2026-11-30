import { normalize } from "./normalize.js";

/** Distância de Levenshtein entre duas strings, contada em code points. */
export function levenshtein(a: string, b: string): number {
  const x = Array.from(a);
  const y = Array.from(b);
  if (x.length === 0) return y.length;
  if (y.length === 0) return x.length;

  let prev = Array.from({ length: y.length + 1 }, (_, j) => j);
  for (let i = 1; i <= x.length; i++) {
    const cur: number[] = [i];
    for (let j = 1; j <= y.length; j++) {
      const cost = x[i - 1] === y[j - 1] ? 0 : 1;
      cur[j] = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + cost);
    }
    prev = cur;
  }
  return prev[y.length]!;
}

/** Similaridade entre duas strings já normalizadas. Qualquer string vazia dá 0. */
export function similarityNormalized(a: string, b: string): number {
  if (a.length === 0 || b.length === 0) return 0;
  const maxLen = Math.max(Array.from(a).length, Array.from(b).length);
  return 1 - levenshtein(a, b) / maxLen;
}

/**
 * Similaridade de 0 a 1 entre dois textos, com base em `normalize` de ambos.
 * Se algum dos dois ficar vazio depois de normalizar (inclusive os dois), o resultado é 0.
 */
export function similarity(a: string, b: string): number {
  return similarityNormalized(normalize(a), normalize(b));
}
