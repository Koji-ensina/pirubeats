/** Catálogo pequeno só para o servidor falso (?mock=1). */
export interface MockSong {
  id: string;
  artist: string;
  title: string;
  year: number;
  youtubeId?: string;
}

const s = (artist: string, title: string, year: number, youtubeId?: string): MockSong => ({
  id: `${artist}-${title}`.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
  artist,
  title,
  year,
  youtubeId,
});

export const MOCK_SONGS: MockSong[] = [
  s("Elvis Presley", "Hound Dog", 1956),
  s("Chuck Berry", "Johnny B. Goode", 1958),
  s("Tom Jobim", "Garota de Ipanema", 1962),
  s("Jorge Ben Jor", "Mas Que Nada", 1963),
  s("The Beatles", "Hey Jude", 1968),
  s("Gilberto Gil", "Aquele Abraço", 1969),
  s("Led Zeppelin", "Stairway to Heaven", 1971),
  s("Roberto Carlos", "Detalhes", 1971),
  s("Rita Lee", "Ovelha Negra", 1975),
  s("Queen", "Bohemian Rhapsody", 1975),
  s("ABBA", "Dancing Queen", 1976),
  s("Raul Seixas", "Maluco Beleza", 1977),
  s("Bee Gees", "Stayin' Alive", 1977),
  s("Pink Floyd", "Another Brick in the Wall", 1979),
  s("AC/DC", "Back in Black", 1980),
  s("Michael Jackson", "Thriller", 1982),
  s("Michael Jackson", "Billie Jean", 1983),
  s("Lulu Santos", "Como uma Onda", 1983),
  s("Cyndi Lauper", "Girls Just Want to Have Fun", 1983),
  s("Paralamas do Sucesso", "Óculos", 1984),
  s("a-ha", "Take On Me", 1985),
  s("Cazuza", "Exagerado", 1985),
  s("Barão Vermelho", "Pro Dia Nascer Feliz", 1985),
  s("Rick Astley", "Never Gonna Give You Up", 1987, "dQw4w9WgXcQ"),
  s("Whitney Houston", "I Wanna Dance with Somebody", 1987),
  s("Guns N' Roses", "Sweet Child o' Mine", 1987),
  s("Legião Urbana", "Pais e Filhos", 1989),
  s("Djavan", "Oceano", 1989),
  s("Madonna", "Like a Prayer", 1989),
  s("Nirvana", "Smells Like Teen Spirit", 1991),
  s("Oasis", "Wonderwall", 1995),
  s("Mamonas Assassinas", "Pelados em Santos", 1995),
  s("Skank", "Garota Nacional", 1996),
  s("Racionais MC's", "Diário de um Detento", 1997),
  s("Charlie Brown Jr.", "Zóio de Lula", 1997),
  s("Britney Spears", "...Baby One More Time", 1998),
  s("Daft Punk", "One More Time", 2000),
  s("Eminem", "Lose Yourself", 2002),
  s("Beyoncé", "Crazy in Love", 2003),
  s("Amy Winehouse", "Rehab", 2006),
  s("Rihanna", "Umbrella", 2007),
  s("Lady Gaga", "Poker Face", 2008),
  s("Adele", "Rolling in the Deep", 2010),
  s("Pharrell Williams", "Happy", 2013),
  s("Mark Ronson", "Uptown Funk", 2014),
  s("Marília Mendonça", "Infiel", 2016),
  s("The Weeknd", "Blinding Lights", 2019),
  s("Billie Eilish", "bad guy", 2019),
  s("Dua Lipa", "Levitating", 2020),
  s("Anitta", "Envolver", 2021),
];

export const MOCK_BOTS = [
  { nickname: "Bia", avatar: "🦊" },
  { nickname: "Téo", avatar: "🐙" },
  { nickname: "Lia", avatar: "🦄" },
];

/** WAV curto (tom baixo) como data URI: dá para ouvir o <audio> do DJ sem rede. */
export function toneDataUri(seconds = 2, freq = 330): string {
  const rate = 8000;
  const n = rate * seconds;
  const buf = new ArrayBuffer(44 + n);
  const v = new DataView(buf);
  const w = (o: number, t: string) => [...t].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  w(0, "RIFF");
  v.setUint32(4, 36 + n, true);
  w(8, "WAVEfmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, rate, true);
  v.setUint32(28, rate, true);
  v.setUint16(32, 1, true);
  v.setUint16(34, 8, true);
  w(36, "data");
  v.setUint32(40, n, true);
  for (let i = 0; i < n; i++) {
    const env = Math.min(1, i / 400, (n - i) / 400);
    v.setUint8(44 + i, 128 + Math.round(Math.sin((2 * Math.PI * freq * i) / rate) * 10 * env));
  }
  let bin = "";
  const bytes = new Uint8Array(buf);
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i] ?? 0);
  return `data:audio/wav;base64,${btoa(bin)}`;
}
