/* Improvisa de ponta a ponta contra o servidor REAL: landing → modo → TV cria a sala → dois celulares entram.
 * Uso: com `npm run dev:server` e o site rodando,
 *   BASE=http://localhost:3000 node apps/web/e2e/improvisa.cjs
 * Sai com código 1 se algo falhar. */
const { chromium } = require("playwright");
const path = require("path");
const fs = require("fs");

const BASE = process.env.BASE || "http://localhost:3000";
const OUT = process.env.OUT || path.join(__dirname, "..", "screenshots", "improvisa");
fs.mkdirSync(OUT, { recursive: true });
const problems = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function watch(page, name) {
  page.on("pageerror", (e) => problems.push(`${name}: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() === "error" && !/Failed to load resource|ERR_/i.test(m.text())) problems.push(`${name} console: ${m.text()}`);
  });
}
function check(cond, msg) {
  if (!cond) problems.push(`FALHOU: ${msg}`);
  console.log(`${cond ? "ok " : "ERRO"} ${msg}`);
}

(async () => {
  const browser = await chromium.launch();
  const ctx = (opts) => browser.newContext({ locale: "pt-BR", ...opts });

  // Landing no computador
  const desk = await (await ctx({ viewport: { width: 1280, height: 800 }, reducedMotion: "reduce" })).newPage();
  watch(desk, "landing");
  await desk.goto(`${BASE}/improvisa`);
  await desk.getByRole("link", { name: /JOGAR/ }).waitFor();
  await desk.screenshot({ path: path.join(OUT, "landing.png"), fullPage: true });
  const person = desk.locator(".person").nth(1);
  await person.hover();
  await sleep(250);
  await desk.screenshot({ path: path.join(OUT, "landing-hover.png") });
  check((await person.locator(".mouth-laugh").evaluate((el) => getComputedStyle(el).opacity)) === "1", "pessoa ri ao passar o mouse");

  await desk.getByRole("link", { name: /JOGAR/ }).click();
  await desk.getByText("No rolê").first().waitFor();
  check((await desk.getByText("em breve").count()) === 1, "modo Em casa aparece como 'em breve'");
  await desk.screenshot({ path: path.join(OUT, "modos.png") });
  await desk.getByRole("link", { name: /No rolê/ }).click();
  await desk.getByRole("link", { name: "Criar sala na TV" }).waitFor();
  await desk.screenshot({ path: path.join(OUT, "rolê.png") });

  // TV
  const tv = await (await ctx({ viewport: { width: 1920, height: 1080 } })).newPage();
  watch(tv, "tv");
  await tv.goto(`${BASE}/improvisa/tv`);
  await tv.locator(".tv-code").waitFor({ timeout: 90000 });
  const code = (await tv.locator(".tv-code").innerText()).trim();
  check(/^[A-Z]{4}$/.test(code), `TV criou a sala ${code}`);
  await tv.screenshot({ path: path.join(OUT, "tv-vazia.png") });

  // Celulares
  const phones = [];
  for (const [nick, i] of [["Ana", 0], ["Beto", 1], ["Cris", 2]]) {
    const c = await ctx({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const page = await c.newPage();
    watch(page, `cel-${nick}`);
    await page.goto(`${BASE}/improvisa/p/${code}`);
    await page.getByLabel(/apelido/i).first().fill(nick);
    if (i === 0) await page.screenshot({ path: path.join(OUT, "cel-entrar.png") });
    await page.getByRole("button", { name: /Entrar/ }).click();
    await page.getByText("você está dentro").waitFor({ timeout: 15000 });
    phones.push(page);
  }
  await phones[0].screenshot({ path: path.join(OUT, "cel-lobby.png") });
  await tv.getByText("Já dá para jogar").waitFor({ timeout: 10000 });
  for (const n of ["Ana", "Beto", "Cris"]) check((await tv.locator(".tv-pname", { hasText: n }).count()) === 1, `TV mostra ${n}`);
  await tv.screenshot({ path: path.join(OUT, "tv-lobby.png") });

  // Apelido repetido
  const dup = await (await ctx({ viewport: { width: 390, height: 844 }, isMobile: true })).newPage();
  watch(dup, "cel-dup");
  await dup.goto(`${BASE}/improvisa/p/${code}`);
  await dup.getByLabel(/apelido/i).first().fill("ana");
  await dup.getByRole("button", { name: /Entrar/ }).click();
  await dup.getByText(/apelido/i).last().waitFor({ timeout: 8000 });
  check((await dup.locator(".alert").count()) > 0, "apelido repetido é recusado com aviso");

  // Endereço curto do celular
  const short = await (await ctx({ viewport: { width: 390, height: 844 } })).newPage();
  await short.goto(`${BASE}/improvisa/entrar`);
  await short.getByPlaceholder("CÓDIGO").fill(code);
  await short.getByRole("button", { name: "Entrar" }).click();
  await short.getByLabel(/apelido/i).first().waitFor({ timeout: 8000 });
  check(short.url().endsWith(`/improvisa/p/${code}`), "/improvisa/entrar leva ao celular da sala");

  // Sala inexistente
  const bad = await (await ctx({ viewport: { width: 390, height: 844 } })).newPage();
  await bad.goto(`${BASE}/improvisa/p/ZZZZ`);
  await bad.getByText(/Não achei a sala/).waitFor({ timeout: 8000 });
  check(true, "sala inexistente avisa");

  // Recarregar a TV e um celular: voltam para o mesmo lugar
  await tv.reload();
  await tv.locator(".tv-code").waitFor({ timeout: 15000 });
  check((await tv.locator(".tv-code").innerText()).trim() === code, "TV recarregada volta para a mesma sala");
  await phones[1].reload();
  await phones[1].getByText("você está dentro").waitFor({ timeout: 15000 });
  await sleep(500);
  check((await tv.locator(".tv-pname").count()) === 3, "recarregar não duplica jogador");

  // Celular sai
  await phones[2].getByRole("button", { name: "Sair" }).click();
  await tv.waitForFunction(() => document.querySelectorAll(".tv-pname").length === 2, null, { timeout: 8000 });
  check(true, "quem sai some da TV");

  // Landing no celular
  const m = await (await ctx({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: "reduce" })).newPage();
  await m.goto(`${BASE}/improvisa`);
  await m.getByRole("link", { name: /JOGAR/ }).waitFor();
  await m.screenshot({ path: path.join(OUT, "landing-cel.png"), fullPage: true });

  await browser.close();
  if (problems.length) {
    console.error("\nPROBLEMAS:\n" + problems.join("\n"));
    process.exit(1);
  }
  console.log("\nTudo certo.");
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
