// Gera demo/dist/: engine.js (o motor do jogo, sem minificar) + os arquivos da demonstração.
// Uso: node packages/improvisa/demo/build.mjs
import { build } from "esbuild";
import { cp, mkdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, "dist");
await mkdir(out, { recursive: true });
await build({ entryPoints: [join(here, "../src/index.ts")], bundle: true, format: "esm", target: "es2022", outfile: join(out, "engine.js"), logLevel: "info" });
for (const f of ["index.html", "demo.js", "demo.css"]) await cp(join(here, f), join(out, f));
console.log("demo pronta em", out);
