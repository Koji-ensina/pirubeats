/** Os 12 primeiros são os avatares antigos (perfis salvos continuam válidos). */
export const AVATARS = [
  // bichos
  "🦊", "🐙", "🦄", "🐸", "🦁", "🐼", "🦉", "🐳", "🐯", "🦖", "🐝", "🦩",
  "🐶", "🐱", "🐵", "🐰", "🐨", "🐧", "🐢", "🦋", "🐬", "🦈",
  // comida
  "🍕", "🍔", "🍟", "🍩", "🍦", "🍓", "🍉", "🍌", "🌮", "🍿",
  // céu e natureza
  "🚀", "🌙", "⭐", "🌈", "🔥", "⚡",
  // esportes e jogos
  "⚽", "🏀", "🎯", "🎮",
  // música
  "🎧", "🎸", "🎤", "🥁", "🎹", "🎺",
];

const NICK_KEY = "cronobeat.profile";

export interface Profile {
  nickname: string;
  avatar: string;
}

export function loadProfile(): Profile | null {
  try {
    const raw = window.localStorage.getItem(NICK_KEY);
    return raw ? (JSON.parse(raw) as Profile) : null;
  } catch {
    return null;
  }
}

export function saveProfile(p: Profile): void {
  try {
    window.localStorage.setItem(NICK_KEY, JSON.stringify(p));
  } catch {
    /* ignorado */
  }
}

/** Cor estável a partir de um texto (para discos e fichas). */
export function hueOf(text: string): number {
  let h = 0;
  for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) % 360;
  return h;
}
