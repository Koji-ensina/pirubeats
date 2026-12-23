/** Gêneros de apresentação: temas, viradas, provocações da plateia e histórias de exemplo. */

export interface GenreOption {
  id: string;
  name: string;
  emoji: string;
}

/** Um slide pronto (mesmos limites dos slides dos jogadores: título 40, frase 90). */
export interface StorySlide {
  title: string;
  caption: string;
  emoji: string;
}

/** História de exemplo: começa num tema e "vira" para outro assunto. */
export interface Story {
  /** kebab-case, único dentro do gênero. */
  id: string;
  title: string;
  /** Assunto em que a história começa. */
  theme: string;
  /** Para onde ela vira, em uma frase (ex.: "de aracnídeos para o Homem-Aranha"). */
  twist: string;
  /** Roteiro: uma frase por slide (5 ou 6). */
  beats: string[];
  /** Os slides montados, na mesma quantidade e ordem de `beats`. */
  slides: StorySlide[];
}

export interface Genre extends GenreOption {
  /** Uma frase explicando o gênero para quem vai votar. */
  blurb: string;
  /** Assuntos iniciais sorteados para a rodada 1 (mínimo 20). */
  themes: string[];
  /** Ideias de virada para o botão "Me dá uma ideia" (mínimo 16). Frases curtas, no imperativo ou como pergunta. */
  twists: string[];
  /** Provocações que a plateia (e, depois, os espectadores fantasmas) mandam no chat. `{slide}` vira o título do slide (mínimo 12). */
  prompts: string[];
  /** Histórias de exemplo (mínimo 4). */
  stories: Story[];
}

import documentario from "./content/documentario";
import terror from "./content/terror";
import startup from "./content/startup";
import aula from "./content/aula";
import fofoca from "./content/fofoca";
import culinaria from "./content/culinaria";
import esporte from "./content/esporte";
import viagem from "./content/viagem";
import teleshopping from "./content/teleshopping";
import telejornal from "./content/telejornal";
import reality from "./content/reality";
import superheroi from "./content/superheroi";

export const GENRES: Genre[] = [
  documentario,
  terror,
  startup,
  aula,
  fofoca,
  culinaria,
  esporte,
  viagem,
  teleshopping,
  telejornal,
  reality,
  superheroi,
];

export function genreById(id: string): Genre | undefined {
  return GENRES.find((g) => g.id === id);
}

export function toOption(g: Genre): GenreOption {
  return { id: g.id, name: g.name, emoji: g.emoji };
}
