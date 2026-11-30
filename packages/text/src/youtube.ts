import { normalize } from "./normalize.js";
import { similarityNormalized } from "./similarity.js";

/** Conteúdo de parênteses/colchetes que é marcador de vídeo e não faz parte do título. */
const JUNK_BRACKET =
  /official|oficial|videoclipe|video clipe|music video|lyric|letra|\baudio\b|visuali[sz]er|\bhd\b|\b4k\b|\bmv\b|clipe|ao vivo|^live\b|remaster|\bfeat\b|\bft\.|\bprod\./;

/** Peça (separada por "|" ou travessão) que é só marcador: "| Ao Vivo", "- Official Video". */
const JUNK_PIECE =
  /^(?:ao vivo|live|official video|official music video|music video|video oficial|v[ií]deo oficial|clipe oficial|videoclipe|lyric video|lyrics|[aá]udio oficial|visuali[sz]er|hd|4k|mv)$/i;

/** Marcador solto no fim, sem colchetes: "Envolver Official Music Video". */
const TRAILING_MARKER =
  /\s+(?:official music video|official video|music video|lyric video|clipe oficial|v[ií]deo oficial|[aá]udio oficial|visuali[sz]er)\s*$/i;

/** Separador entre artista e título: travessão ou barra vertical, com espaços em volta. */
const PIECE_SEPARATOR = /\s+[-–—|]\s+/;

/** Aspas que podem envolver o título ("Oceano", “Oceano”, «Oceano»). */
const QUOTE = `["“”«»]`;

/** Minúsculas e sem acentos, para casar marcadores com ou sem acento. */
function fold(s: string): string {
  return s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

/** Remove "feat."/"ft."/"featuring" e o que vem depois, no fim de um nome. */
function stripFeaturing(s: string): string {
  return s.replace(/\s+(?:feat\.?|ft\.?|featuring)\s+.*$/i, "");
}

/** Tira aspas, espaços e separadores que sobraram nas pontas. */
function cleanPart(s: string): string {
  return stripFeaturing(s)
    .replace(new RegExp(`^(?:${QUOTE}|\\s)+|(?:${QUOTE}|\\s)+$`, "g"), "")
    .replace(/^[\s\-–—|:]+|[\s\-–—|:]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Nome do canal sem sufixos de canal oficial: "Anitta - Topic" -> "Anitta", "AnittaVEVO" -> "Anitta". */
function channelName(channel: string): string {
  return channel
    .replace(/\s*-\s*topic$/i, "")
    .replace(/vevo$/i, "")
    .replace(/\s+(?:oficial|official)$/i, "")
    .trim();
}

/** Diz se uma parte do título bate com o nome do canal (igual, parecido ou contido). */
function matchesChannel(part: string, name: string): boolean {
  const np = normalize(part);
  const nc = normalize(name);
  if (np.length === 0 || nc.length === 0) return false;
  if (np === nc || similarityNormalized(np, nc) >= 0.8) return true;
  return np.length >= 4 && nc.length >= 4 && (np.includes(nc) || nc.includes(np));
}

/**
 * Tenta separar artista e título de um título de vídeo do YouTube.
 *
 * - Marcadores ("Official Video", "Clipe Oficial", "Lyric Video", "[HD]", "| Ao Vivo"...) são descartados.
 * - Título entre aspas ("Djavan \"Oceano\"") fica com o texto antes das aspas como artista.
 * - Com dois lados separados por " - ", " – ", " — " ou " | ": se o canal bater com um dos lados,
 *   esse lado é o artista. Sem canal que decida, o primeiro lado é o artista.
 * - Canal "X - Topic" (música automática do YouTube): o artista é X e o título é o vídeo inteiro.
 * - Canal "XVEVO": o artista é X, e um título sem separador é a música.
 *
 * Retorna null se não conseguir separar artista e título.
 */
export function cleanYouTubeTitle(
  raw: string,
  channel?: string,
): { artist: string; title: string } | null {
  let text = raw.replace(/\s+/g, " ").trim();
  if (text.length === 0) return null;

  const topic = channel !== undefined && /-\s*topic$/i.test(channel.trim());
  const vevo = channel !== undefined && /vevo$/i.test(channel.trim());
  const name = channel !== undefined ? channelName(channel) : "";

  // 1. Parênteses e colchetes que são marcadores (conteúdo comum, como "(Remix)", fica).
  text = text.replace(/\(([^()]*)\)|\[([^[\]]*)\]/g, (whole, p1?: string, p2?: string) => {
    const inner = p1 ?? p2 ?? "";
    return JUNK_BRACKET.test(fold(inner)) ? " " : whole;
  });
  text = text.replace(TRAILING_MARKER, "").replace(/\s+/g, " ").trim();

  // 2. Título entre aspas.
  const quoted = new RegExp(`^(.*?)\\s*${QUOTE}\\s*(.+?)\\s*${QUOTE}(.*)$`).exec(text);
  if (quoted) {
    const before = cleanPart(quoted[1] ?? "");
    const title = cleanPart(quoted[2] ?? "");
    if (before.length > 0) {
      return title.length > 0 ? { artist: before, title } : null;
    }
    // Aspas no começo: o artista pode vir depois, separado por travessão.
    const after = cleanPart(quoted[3] ?? "");
    if (after.length > 0 && title.length > 0) return { artist: after, title };
    if (title.length > 0 && name.length > 0 && (topic || vevo)) return { artist: name, title };
    return null;
  }

  // 3. Peças separadas por travessão ou barra, sem os marcadores soltos.
  const pieces = text
    .split(PIECE_SEPARATOR)
    .map((p) => p.trim())
    .filter((p) => p.length > 0 && !JUNK_PIECE.test(p));

  if (pieces.length === 0) return null;

  if (pieces.length === 1) {
    const title = cleanPart(pieces[0] ?? "");
    if (title.length === 0 || name.length === 0 || !(topic || vevo)) return null;
    return { artist: name, title };
  }

  const first = cleanPart(pieces[0] ?? "");
  const second = cleanPart(pieces[1] ?? "");

  if (topic) {
    // Música automática: o canal é o artista; se uma peça bater com o canal, a outra é o título.
    if (matchesChannel(first, name) && second.length > 0) return { artist: first, title: second };
    if (matchesChannel(second, name) && first.length > 0) return { artist: second, title: first };
    const whole = cleanPart(pieces.join(" - "));
    return whole.length > 0 ? { artist: name, title: whole } : null;
  }

  if (first.length === 0 || second.length === 0) return null;

  if (name.length > 0) {
    const firstMatches = matchesChannel(first, name);
    const secondMatches = matchesChannel(second, name);
    if (secondMatches && !firstMatches) return { artist: second, title: first };
  }

  // Sem canal que decida: o primeiro lado é o artista (padrão "Artista - Música").
  return { artist: first, title: second };
}
