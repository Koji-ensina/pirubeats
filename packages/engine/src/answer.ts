/**
 * Matcher simples (sem tolerância), útil em testes. O padrão do engine é matchesAnswer de @cronobeat/text.
 * O engine recebe a função por injeção (createEngine({ matchesAnswer })), então o
 * orquestrador troca pela versão de @cronobeat/text na integração.
 */
export type MatchesAnswer = (guess: string, target: string, kind?: "artist" | "title") => boolean;

export function simpleNormalize(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export const simpleMatchesAnswer: MatchesAnswer = (guess, target) => {
  const g = simpleNormalize(guess);
  return g.length > 0 && g === simpleNormalize(target);
};
