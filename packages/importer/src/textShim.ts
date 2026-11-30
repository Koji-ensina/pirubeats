/**
 * Substituto local de `@cronobeat/text` (mesmas assinaturas). O orquestrador troca
 * por `import { ... } from "@cronobeat/text"` quando o pacote entrar.
 */

/** Minúsculas, sem acentos, sem pontuação, espaços colapsados. */
export function normalize(input: string): string {
  return input
    .normalize("NFD")
    .replace(/\p{M}+/gu, "")
    .toLowerCase()
    .replace(/&/g, " e ")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      cur[j] = Math.min((cur[j - 1] ?? 0) + 1, (prev[j] ?? 0) + 1, (prev[j - 1] ?? 0) + cost);
    }
    prev = cur;
  }
  return prev[b.length] ?? 0;
}

/** Similaridade 0..1 entre dois textos (maior entre Levenshtein e interseção de palavras). */
export function similarity(a: string, b: string): number {
  const na = normalize(a);
  const nb = normalize(b);
  if (!na && !nb) return 1;
  if (!na || !nb) return 0;
  if (na === nb) return 1;
  const lev = 1 - levenshtein(na, nb) / Math.max(na.length, nb.length);
  const ta = new Set(na.split(" "));
  const tb = new Set(nb.split(" "));
  let inter = 0;
  for (const t of ta) if (tb.has(t)) inter++;
  const jac = inter / (ta.size + tb.size - inter);
  return Math.max(lev, jac);
}

/** "Djavan - Oceano!" -> "djavan-oceano". */
export function slugify(input: string): string {
  return normalize(input).replace(/\s+/g, "-");
}

const NOISE_PARENS =
  /\s*[\(\[][^\)\]]*(official|oficial|video|vídeo|clipe|clip|lyric|lyrics|letra|audio|áudio|visualizer|hd|4k|remaster|ao vivo|live|legendado)[^\)\]]*[\)\]]/gi;
const NOISE_TAIL = /\s*[-–—|]\s*(official\s.*|video\s?clipe.*|clipe\s?oficial.*|lyrics?.*|letra.*|audio.*|topic)$/i;

/** Tira lixo típico de título do YouTube e tenta separar "Artista - Música". */
export function cleanYouTubeTitle(raw: string, channel?: string): { artist?: string; title: string } {
  let t = raw.replace(NOISE_PARENS, "").replace(NOISE_TAIL, "").replace(/\s+/g, " ").trim();
  t = t.replace(/\s+(ft\.?|feat\.?)\s+.*$/i, "").trim();
  const m = t.match(/^(.+?)\s+[-–—]\s+(.+)$/);
  if (m) return { artist: m[1]!.trim(), title: m[2]!.trim() };
  const ch = channel?.replace(/\s*-\s*topic$/i, "").replace(/vevo$/i, "").trim();
  return ch ? { artist: ch, title: t } : { title: t };
}
