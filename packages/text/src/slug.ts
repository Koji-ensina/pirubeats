import { normalize } from "./normalize.js";

/**
 * Identificador estável de uma música: "djavan-oceano" para ("Djavan", "Oceano").
 * Usa `normalize` sobre "artista título" e troca os espaços por hífens.
 */
export function slugify(artist: string, title: string): string {
  return normalize(`${artist} ${title}`).replace(/ /g, "-");
}
