import { getRedirectTarget } from "./redirect.js";
import type { FetchLike, ParsedInput, TrackQuery } from "./types.js";
import { MAX_TRACKS } from "./types.js";

const DEEZER_PLAYLIST = /deezer\.com\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?playlist\/(\d+)/i;
const SHORT_HOSTS = /^(?:https?:\/\/)?(?:link\.deezer\.com|deezer\.page\.link)\//i;
const YT_HOST = /^(?:https?:\/\/)?(?:www\.|m\.|music\.)?(?:youtube\.com|youtu\.be)\//i;

/** Remove numeração ("1.", "02)", "#3 -"), marcadores e espaços. */
export function stripLineNoise(line: string): string {
  let l = line.replace(/\s+/g, " ").trim().replace(/^(?:[-*•·]\s+)/, "");
  // "1." "02)" "#3:" — numeração clara.
  l = l.replace(/^#?\d{1,3}\s*[.)\]:]\s*/, "");
  // "1 - Artista - Música": só é numeração se sobrar outro separador (senão "99 - Toto" seria cortado).
  const dash = l.match(/^#?\d{1,3}\s+[-–—]\s+(.*)$/);
  if (dash && /\s[-–—]\s/.test(dash[1]!)) l = dash[1]!;
  return l.trim();
}

/** Uma linha "A - B" -> consulta. Separador: hífen/travessão com espaços; sem espaços só se houver um único. */
export function parseTextLine(rawLine: string): TrackQuery | null {
  const line = stripLineNoise(rawLine);
  if (!line) return null;
  let parts = line.split(/\s+[-–—]\s+/);
  if (parts.length < 2) {
    const loose = line.split(/[–—]/);
    if (loose.length === 2) parts = loose;
    else {
      const hy = line.split("-");
      parts = hy.length === 2 ? hy : [line];
    }
  }
  if (parts.length < 2) return { raw: rawLine.trim(), artist: "", title: line, ambiguous: true };
  // Mais de um separador: o primeiro segmento é um lado, o resto o outro (títulos como "Pra Você - Ao Vivo" são raros).
  const a = parts[0]!.trim();
  const b = parts.slice(1).join(" - ").trim();
  return { raw: rawLine.trim(), artist: a, title: b, ambiguous: true };
}

export function parseTextLines(text: string): TrackQuery[] {
  const out: TrackQuery[] = [];
  for (const l of text.split(/\r?\n/)) {
    const q = parseTextLine(l);
    if (q) out.push(q);
    if (out.length >= MAX_TRACKS) break;
  }
  return out;
}

function matchPlaylist(url: string): ParsedInput | null {
  const dz = url.match(DEEZER_PLAYLIST);
  if (dz) return { kind: "deezer", playlistId: dz[1]! };
  if (YT_HOST.test(url)) {
    const list = url.match(/[?&]list=([\w-]+)/);
    if (list) return { kind: "youtube", playlistId: list[1]! };
  }
  return null;
}

/**
 * Detecta o tipo de entrada: link de playlist do Deezer (inclusive links curtos, resolvidos
 * seguindo o redirecionamento), de playlist do YouTube / YouTube Music, ou texto "uma música por linha".
 */
export async function parsePlaylistInput(input: string, opts: { fetch?: FetchLike } = {}): Promise<ParsedInput> {
  const trimmed = input.trim();
  if (!trimmed.includes("\n") && /^(https?:\/\/|[\w.-]+\.\w{2,}\/)/i.test(trimmed)) {
    const direct = matchPlaylist(trimmed);
    if (direct) return direct;
    if (SHORT_HOSTS.test(trimmed)) {
      const target = await getRedirectTarget(trimmed.startsWith("http") ? trimmed : `https://${trimmed}`, opts.fetch ?? fetch);
      const resolved = target ? matchPlaylist(target) : null;
      if (resolved) return resolved;
      throw new Error("Não consegui resolver esse link curto do Deezer para uma playlist.");
    }
    if (YT_HOST.test(trimmed)) throw new Error("Esse link do YouTube não é de uma playlist (falta o parâmetro list=).");
  }
  const queries = parseTextLines(trimmed);
  if (!queries.length) throw new Error("Entrada vazia: cole um link de playlist ou uma música por linha.");
  return { kind: "text", queries };
}
