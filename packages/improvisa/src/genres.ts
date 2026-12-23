/** Gêneros de apresentação e os temas sorteados dentro de cada um. */

export interface GenreOption {
  id: string;
  name: string;
  emoji: string;
}

export interface Genre extends GenreOption {
  themes: string[];
}

export const GENRES: Genre[] = [
  { id: "documentario", name: "Documentário", emoji: "🎬", themes: ["Aracnídeos", "A vida das abelhas", "Pinguins", "O fundo do mar", "Dinossauros", "Vulcões", "Formigas", "Camaleões"] },
  { id: "terror", name: "Terror", emoji: "👻", themes: ["A casa abandonada", "O elevador do 13º andar", "A boneca antiga", "O hotel vazio", "A estrada de madrugada", "O porão", "O espelho", "A floresta à noite"] },
  { id: "startup", name: "Pitch de startup", emoji: "🚀", themes: ["Uber de guarda-chuva", "Netflix de receitas", "App para achar meia perdida", "Airbnb de sofá", "Tinder de pets", "Delivery de abraço", "Spotify de sons de chuva", "Academia de cochilo"] },
  { id: "aula", name: "Aula de escola", emoji: "📚", themes: ["Revolução Francesa", "Sistema solar", "Fotossíntese", "Pirâmides do Egito", "Ciclo da água", "Tabela periódica", "Descobrimento do Brasil", "Teorema de Pitágoras"] },
  { id: "fofoca", name: "Fofoca", emoji: "🗣️", themes: ["O vizinho do 302", "A festa de ontem", "O casamento surpresa", "O grupo da família", "O novo estagiário", "O cachorro da síndica", "O churrasco cancelado", "A reunião de condomínio"] },
  { id: "culinaria", name: "Receita de cozinha", emoji: "🍳", themes: ["Bolo de cenoura", "Feijoada", "Brigadeiro", "Macarrão instantâneo gourmet", "Pão de queijo", "Pizza de abacaxi", "Churrasco", "Sushi"] },
  { id: "esporte", name: "Narração de esporte", emoji: "⚽", themes: ["Final da Copa", "Corrida de tartarugas", "Campeonato de xadrez", "Vôlei de praia", "Maratona", "Luta de sumô", "Pesca esportiva", "Skate"] },
  { id: "viagem", name: "Roteiro de viagem", emoji: "✈️", themes: ["Patagônia", "Japão", "Praias do Nordeste", "Egito", "Islândia", "Paris", "Amazônia", "Mochilão pela Europa"] },
];

export function genreById(id: string): Genre | undefined {
  return GENRES.find((g) => g.id === id);
}

export function toOption(g: Genre): GenreOption {
  return { id: g.id, name: g.name, emoji: g.emoji };
}
