import { normalize, similarity } from "@cronobeat/text";

export interface YtCandidate {
  videoId: string;
  title: string;
  channel: string;
  seconds: number;
}

function parseLength(s?: string): number {
  if (!s) return 0;
  return s.split(":").reduce((acc, p) => acc * 60 + Number(p), 0);
}

function walk(node: unknown, out: YtCandidate[]): void {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) return void node.forEach((n) => walk(n, out));
  const o = node as Record<string, any>;
  const v = o.videoRenderer;
  if (v?.videoId) {
    out.push({
      videoId: v.videoId,
      title: v.title?.runs?.[0]?.text ?? "",
      channel: v.ownerText?.runs?.[0]?.text ?? "",
      seconds: parseLength(v.lengthText?.simpleText),
    });
    return;
  }
  for (const x of Object.values(o)) walk(x, out);
}

/** Busca na página pública; tenta de novo quando vem vazio (resposta intermitente do YouTube). */
export async function searchYouTube(query: string, attempts = 4): Promise<YtCandidate[]> {
  for (let i = 0; i < attempts; i++) {
    try {
      const res = await fetch(`https://www.youtube.com/results?hl=en&search_query=${encodeURIComponent(query)}`, {
        headers: { "Accept-Language": "en-US,en;q=0.9", "User-Agent": "Mozilla/5.0 (compatible; Cronobeat)" },
      });
      const m = res.ok ? (await res.text()).match(/var ytInitialData\s*=\s*(\{.*?\});\s*<\/script>/s) : null;
      if (m) {
        const out: YtCandidate[] = [];
        walk(JSON.parse(m[1]!), out);
        if (out.length) return out;
      }
    } catch {
      /* rede/redirecionamento: tenta de novo */
    }
    await new Promise((r) => setTimeout(r, 2000 * (i + 1)));
  }
  return [];
}

/** 200 = pode embutir; 401/403 = não; qualquer outra coisa = tratamos como não verificado. */
export async function oembedOk(videoId: string): Promise<boolean> {
  try {
    const res = await fetch(`https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${videoId}`)}&format=json`);
    return res.status === 200;
  } catch {
    return false;
  }
}

const BAD = /\b(live|ao vivo|cover|karaoke|karaok[eê]|remix|instrumental|reaction|react|tutorial|aula|acoustic|ac[uú]stico|sped up|slowed|8d|nightcore|piano|violao|violão|versão|version|legendado|tradu[cç][aã]o|traduzido|letra|lyrics?)\b/i;
const NOT_OFFICIAL_BAD = /\b(reaction|tutorial|aula|cover|karaoke)\b/i;

export interface PickedVideo {
  youtubeId?: string;
  youtubeAltId?: string;
}

/** Escolhe vídeo oficial/áudio cuja duração bate com a do Deezer (±10%) e cujo título contém artista e música. */
export async function findVideo(artist: string, title: string, durationSec: number): Promise<PickedVideo> {
  const cands = await searchYouTube(`${artist} ${title}`);
  const a = normalize(artist).split(" ").filter((w) => w.length > 2);
  const t = normalize(title.replace(/\(.*?\)/g, "")).split(" ").filter((w) => w.length > 1);
  const scored = cands
    .filter((c) => c.seconds > 0 && Math.abs(c.seconds - durationSec) <= Math.max(8, durationSec * 0.1))
    .filter((c) => {
      const nt = ` ${normalize(c.title)} `;
      const nc = normalize(c.channel);
      const artistOk = a.some((w) => nt.includes(` ${w} `) || nc.includes(w));
      const titleOk = t.every((w) => nt.includes(` ${w} `)) || similarity(title, c.title) > 0.6;
      return artistOk && titleOk && !NOT_OFFICIAL_BAD.test(c.title) && !(BAD.test(c.title) && !BAD.test(title) && !/\b(letra|lyrics?|lyric)\b/i.test(c.title));
    })
    .map((c) => {
      let s = 0;
      const nc = normalize(c.channel);
      if (/official|oficial|vevo|topic|records|music|gravadora|sony|universal|warner|som livre|emi/i.test(c.channel)) s += 2;
      if (a.some((w) => nc.includes(w))) s += 2;
      if (/official (video|music video|audio)|clipe oficial|video oficial|áudio oficial|audio oficial/i.test(c.title)) s += 1;
      s -= Math.abs(c.seconds - durationSec) / durationSec;
      return { c, s };
    })
    .sort((x, y) => y.s - x.s);
  const out: PickedVideo = {};
  for (const { c } of scored.slice(0, 4)) {
    if (!(await oembedOk(c.videoId))) continue;
    if (!out.youtubeId) out.youtubeId = c.videoId;
    else if (!out.youtubeAltId) {
      out.youtubeAltId = c.videoId;
      break;
    }
  }
  return out;
}
