import type { FetchLike } from "./types.js";

/** Segue redirecionamentos (até 5) e devolve a URL final; aceita também `<meta refresh>`/`og:url` no HTML. */
export async function getRedirectTarget(url: string, doFetch: FetchLike): Promise<string | null> {
  let current = url;
  for (let i = 0; i < 5; i++) {
    const res = await doFetch(current, { redirect: "manual", headers: { "User-Agent": "Mozilla/5.0 Cronobeat" } });
    const loc = res.headers.get("location");
    if (res.status >= 300 && res.status < 400 && loc) {
      current = new URL(loc, current).toString();
      if (/\/playlist\/\d+/.test(current)) return current;
      continue;
    }
    if (res.url && res.url !== current && /\/playlist\/\d+/.test(res.url)) return res.url;
    const html = await res.text().catch(() => "");
    const m =
      html.match(/property=["']og:url["'][^>]*content=["']([^"']+)/i) ??
      html.match(/https?:\/\/(?:www\.)?deezer\.com\/(?:\w{2}\/)?playlist\/\d+/i);
    if (m) return m[1] ?? m[0];
    return /\/playlist\/\d+/.test(current) ? current : null;
  }
  return null;
}
