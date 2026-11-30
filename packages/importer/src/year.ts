import type { Song } from "@cronobeat/shared";
import type { DeezerTrack } from "./types.js";

export interface YearDecision {
  year?: number;
  yearSource?: Song["yearSource"];
  yearFlag?: string;
}

export interface YearInputs {
  deezerYear?: number;
  mbYear?: number;
  /** O MusicBrainz foi consultado com sucesso. */
  mbReachable: boolean;
  /** O MusicBrainz conhecia a gravação. */
  mbFound: boolean;
  hasIsrc: boolean;
  /** Título + versão + álbum do Deezer, para detectar ao vivo/remaster etc. */
  trackText: string;
  albumTitle?: string;
}

const VERSION_WORDS =
  /\b(ao vivo|live|remaster(?:ed)?|remasterizad[oa]|vers[aã]o|version|regrava[cç][aã]o|re-?recorded|acoustic|ac[uú]stic[oa]|unplugged|remix|demo|anniversary|aniversário|deluxe|mtv|sessions?)\b/i;
const COMPILATION_WORDS = /\b(greatest hits|best of|the very best|collection|cole[cç][aã]o|coletânea|essential|platinum|anthology|sucessos|grandes sucessos|hits)\b/i;

export const yearFromDate = (d?: string): number | undefined => {
  const m = d?.match(/^(\d{4})/);
  const y = m ? Number(m[1]) : undefined;
  return y && y >= 1900 ? y : undefined;
};

export const deezerYear = (t: DeezerTrack): number | undefined => yearFromDate(t.release_date ?? t.album?.release_date);

/** Regra do ano: vale o mais antigo entre MusicBrainz e Deezer; sinaliza o que merece revisão humana. */
export function decideYear(i: YearInputs): YearDecision {
  const flags: string[] = [];
  const { mbYear, deezerYear: dzYear } = i;
  let year: number | undefined;
  let yearSource: Song["yearSource"];
  if (mbYear !== undefined && (dzYear === undefined || mbYear <= dzYear)) {
    year = mbYear;
    yearSource = "musicbrainz";
  } else if (dzYear !== undefined) {
    year = dzYear;
    yearSource = "deezer";
  }
  if (mbYear !== undefined && dzYear !== undefined && Math.abs(mbYear - dzYear) > 1) {
    flags.push(`fontes discordam (MusicBrainz ${mbYear}, Deezer ${dzYear})`);
  }
  const versionHit = VERSION_WORDS.exec(i.trackText)?.[1];
  if (versionHit) flags.push(`título/álbum indica versão ("${versionHit}")`);
  if (!i.hasIsrc) flags.push("sem ISRC");
  if (!i.mbReachable) flags.push("MusicBrainz indisponível");
  else if (!i.mbFound || mbYear === undefined) flags.push("MusicBrainz não achou a gravação");
  if (yearSource === "deezer" && i.albumTitle && COMPILATION_WORDS.test(i.albumTitle)) {
    flags.push(`álbum parece coletânea ("${i.albumTitle}")`);
  }
  return { year, yearSource, yearFlag: flags.length ? flags.join("; ") : undefined };
}
