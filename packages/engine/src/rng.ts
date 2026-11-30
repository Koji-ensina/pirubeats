/**
 * Gerador pseudoaleatório semeável (mulberry32). O estado do gerador mora dentro do
 * GameState, então cada aplicação de ação continua sendo uma função pura.
 */
export function nextRandom(seed: number): { value: number; seed: number } {
  let t = (seed + 0x6d2b79f5) >>> 0;
  const nextSeed = t;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  const value = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  return { value, seed: nextSeed };
}

/** Embaralhamento Fisher-Yates determinístico. Devolve a nova semente. */
export function shuffleInPlace<T>(items: T[], seed: number): number {
  let s = seed;
  for (let i = items.length - 1; i > 0; i--) {
    const r = nextRandom(s);
    s = r.seed;
    const j = Math.floor(r.value * (i + 1));
    const tmp = items[i] as T;
    items[i] = items[j] as T;
    items[j] = tmp;
  }
  return s;
}
