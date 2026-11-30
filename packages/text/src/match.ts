import { normalize } from "./normalize.js";
import { similarityNormalized } from "./similarity.js";

/** Artigos iniciais que podem ser omitidos num palpite ("A Banda" aceita "banda"). */
const LEADING_ARTICLES = new Set(["o", "a", "os", "as", "the", "um", "uma"]);

/** Separadores de duplas: "Chitãozinho e Xororó", "Ana x Pedro", "Simon and Garfunkel". */
const DUO_SEPARATOR = /\s(?:e|x|and)\s/;

/** Tamanho mínimo do palpite para aceitar pelas regras de artigo/dupla. */
const MIN_CHARS_FOR_PARTIAL = 4;

/** Remove um artigo inicial de uma string já normalizada. */
export function stripLeadingArticle(n: string): string {
  const space = n.indexOf(" ");
  if (space === -1) return n;
  return LEADING_ARTICLES.has(n.slice(0, space)) ? n.slice(space + 1) : n;
}

/**
 * Diz se o palpite corresponde ao alvo (artista ou título).
 *
 * Aceita se, depois de `normalize`:
 * 1. os textos são iguais;
 * 2. a similaridade é >= `threshold` (padrão 0,8);
 * 3. para alvos com mais de uma palavra, e palpite com pelo menos 4 caracteres:
 *    - o palpite é o alvo sem artigo inicial ("A Banda" -> "banda");
 *    - o alvo é uma dupla ("X e Y", "X x Y", "X and Y") e o palpite é uma das partes
 *      ("xororo") ou as partes juntas com espaço ("chitaozinho xororo"). Só quando kind != "title".
 *
 * Palpite vazio ou só com espaços é sempre falso.
 */
export function matchesAnswer(
  guess: string,
  target: string,
  opts: { threshold?: number; kind?: "artist" | "title" } = {},
): boolean {
  const threshold = opts.threshold ?? 0.8;
  if (guess.trim() === "") return false;

  const g = normalize(guess);
  const t = normalize(target);
  if (g.length === 0 || t.length === 0) return false;
  if (g === t) return true;
  if (similarityNormalized(g, t) >= threshold) return true;

  if (t.includes(" ") && Array.from(g).length >= MIN_CHARS_FOR_PARTIAL) {
    if (g === stripLeadingArticle(t)) return true;

    // Duplas só fazem sentido para artista: "Pais" não pode valer por "Pais e Filhos".
    if (opts.kind === "title") return false;
    const parts = t.split(DUO_SEPARATOR).filter((p) => p.length > 0);
    if (parts.length > 1) {
      if (parts.includes(g)) return true;
      if (parts.join(" ") === g) return true;
    }
  }

  return false;
}
