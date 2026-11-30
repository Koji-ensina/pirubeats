import { readFileSync } from "node:fs";
import type { FetchLike } from "./types.js";

export const fixture = <T = any>(name: string): T =>
  JSON.parse(readFileSync(new URL(`./__fixtures__/${name}`, import.meta.url), "utf8")) as T;

export const json = (body: unknown, init: ResponseInit = {}) =>
  new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" }, ...init });

/** fetch falso: primeira rota cujo padrão aparece na URL; sem rota = erro (garante que não há rede). */
export function fakeFetch(routes: [string | RegExp, () => Response][], calls: string[] = []): FetchLike {
  return async (url) => {
    calls.push(url);
    for (const [pat, make] of routes) {
      if (typeof pat === "string" ? url.includes(pat) : pat.test(url)) return make();
    }
    throw new Error(`rota sem fixture: ${url}`);
  };
}
