/**
 * Reconstrói data/catalog.json a partir de data/catalog-seed.txt ("Artista - Música | pacote")
 * + correções manuais de ano (data/year-overrides.json) + vídeos verificados (data/catalog-videos.json).
 *
 *   npx tsx packages/importer/src/scripts/build-catalog.ts [--videos] [--only <pacote>] [--raw saida.json]
 *
 * --videos  procura no YouTube (página pública) e confirma pelo oEmbed os vídeos que faltam em catalog-videos.json.
 * Entram no catálogo só músicas com deezerId, prévia e SEM yearFlag pendente (flag só some com correção manual).
 */
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { Song } from "@cronobeat/shared";
import { DeezerClient } from "../deezer.js";
import { importPlaylist } from "../import.js";
import { MusicBrainzClient } from "../musicbrainz.js";
import { YearOverrides } from "../overrides.js";
import { findVideo } from "./youtube-search.js";

const dataFile = (n: string) => fileURLToPath(new URL(`../../../../data/${n}`, import.meta.url));
const args = process.argv.slice(2);
const flag = (n: string) => args.includes(n);
const opt = (n: string) => (args.includes(n) ? args[args.indexOf(n) + 1] : undefined);

interface Video {
  youtubeId?: string;
  youtubeAltId?: string;
  startSeconds?: number;
  /** Ids já procurados sem sucesso, para não repetir a busca. */
  tried?: boolean;
}

const seed = readFileSync(dataFile("catalog-seed.txt"), "utf8")
  .split(/\r?\n/)
  .map((l) => l.trim())
  .filter((l) => l && !l.startsWith("#"))
  .map((l) => {
    const [text, pack] = l.split("|").map((s) => s.trim());
    return { text: text!, pack: pack! };
  });
const packs = [...new Set(seed.map((s) => s.pack))].filter((p) => !opt("--only") || p === opt("--only"));

const overrides = YearOverrides.load(dataFile("year-overrides.json"));
const deezer = new DeezerClient();
// Sem rede para o MusicBrainz (bloqueio/timeout) o cliente se desliga sozinho depois da primeira falha.
const mb = new MusicBrainzClient(fetch, { maxConsecutiveFailures: 1, timeoutMs: 8000 });

const raw: Song[] = [];
const unmatched: string[] = [];
for (const pack of packs) {
  const lines = seed.filter((s) => s.pack === pack).map((s) => s.text);
  console.error(`\n== ${pack}: ${lines.length} candidatas`);
  const r = await importPlaylist(lines.join("\n"), {
    pack,
    deezer,
    musicbrainz: mb,
    overrides: new YearOverrides(),
    maxTracks: 200,
    onProgress: (p) => process.stderr.write(`\r${p.done}/${p.total}   `),
  });
  raw.push(...r.songs);
  unmatched.push(...r.unmatched);
}
console.error(`\nMusicBrainz ${mb.disabled ? "INDISPONÍVEL (anos só do Deezer + revisão manual)" : "ok"}`);
if (opt("--raw")) writeFileSync(opt("--raw")!, JSON.stringify(raw, null, 1));

const videosPath = dataFile("catalog-videos.json");
const videos: Record<string, Video> = existsSync(videosPath) ? JSON.parse(readFileSync(videosPath, "utf8")) : {};

const catalog: Song[] = [];
const pending: string[] = [];
const review: { song: Song; found: Song }[] = [];
for (const found of raw) {
  const fixed = overrides.apply(found);
  const note = overrides.get(found);
  if (fixed.yearFlag) {
    pending.push(`${found.pack} | ${found.artist} - ${found.title} | ${found.year} | ${found.isrc ?? "sem ISRC"} | ${found.yearFlag}`);
    continue;
  }
  if (!fixed.deezerId || !fixed.hasPreview) {
    pending.push(`${found.pack} | ${found.artist} - ${found.title} | sem prévia`);
    continue;
  }
  if (note?.note || fixed.year !== found.year) review.push({ song: fixed, found });
  catalog.push(fixed);
}

if (flag("--videos")) {
  let n = 0;
  for (const s of catalog) {
    const cur = videos[s.id];
    if (cur?.youtubeId || cur?.tried) continue;
    // (entradas sem youtubeId e sem tried são ignoradas aqui e repetidas)
    const track = await deezer.track(s.deezerId!);
    const found: Video = track ? await findVideo(s.artist, s.title, track.duration ?? 0).catch(() => ({})) : {};
    // `tried` só quando a busca respondeu e nada serviu; falha de rede/limite não marca, para a próxima rodada tentar de novo.
    videos[s.id] = "youtubeId" in found ? found : { tried: true };
    await new Promise((r) => setTimeout(r, 1200));
    if (++n % 10 === 0) writeFileSync(videosPath, JSON.stringify(videos, null, 1) + "\n");
    process.stderr.write(`\rvídeos: ${n}   `);
  }
  writeFileSync(videosPath, JSON.stringify(videos, null, 1) + "\n");
}

const out = catalog
  .map((s) => {
    const v = videos[s.id];
    return {
      ...s,
      ...(v?.youtubeId ? { youtubeId: v.youtubeId } : {}),
      ...(v?.youtubeId && v.youtubeAltId ? { youtubeAltId: v.youtubeAltId } : {}),
      ...(v?.youtubeId && v.startSeconds ? { startSeconds: v.startSeconds } : {}),
    };
  })
  .sort((a, b) => a.pack.localeCompare(b.pack) || a.year - b.year || a.artist.localeCompare(b.artist));

if (!opt("--only")) {
  writeFileSync(dataFile("catalog.json"), JSON.stringify(out, null, 2) + "\n");
  const rows = review
    .sort((a, b) => a.song.artist.localeCompare(b.song.artist))
    .map(({ song, found }) => {
      const o = overrides.get(song);
      const was = `${found.year} (${found.yearSource ?? "?"})`;
      return `| ${song.artist} — ${song.title} | ${was} | ${song.year} | ${o?.note ?? ""} |`;
    });
  writeFileSync(
    dataFile("catalog-review.md"),
    [
      "# Revisão de anos do catálogo",
      "",
      "Só os casos duvidosos ou corrigidos. \"Encontrado\" é o ano que as fontes automáticas deram (Deezer; o MusicBrainz estava inacessível no ambiente de geração, ver README). \"Escolhido\" é o que entrou no catálogo (`yearSource: \"manual\"`).",
      "",
      "| Música | Encontrado | Escolhido | Por quê |",
      "| --- | --- | --- | --- |",
      ...rows,
      "",
    ].join("\n"),
  );
}

console.error(`\ncatálogo: ${out.length} músicas; sem vídeo verificado: ${out.filter((s) => !s.youtubeId).length}`);
if (unmatched.length) console.error(`\nnão casaram (${unmatched.length}):\n  ` + unmatched.join("\n  "));
if (pending.length) console.error(`\nsem correção/pendentes (${pending.length}):\n  ` + pending.join("\n  "));
