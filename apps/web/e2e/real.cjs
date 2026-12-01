/* Partida de ponta a ponta contra o servidor de salas REAL (sem mock):
 * DJ cria a sala, dois amigos entram pelo link /s/CÓDIGO e jogam até o fim.
 * Uso: com `npm run dev:server` e o site rodando (dev ou start),
 *   BASE=http://localhost:3000 node apps/web/e2e/real.cjs
 * Sai com código 1 se a partida não terminar ou se algum navegador der erro. */
const { chromium } = require("playwright");
const path = require("path");
const fs = require("fs");

const BASE = process.env.BASE || "http://localhost:3000";
const OUT = process.env.OUT || path.join(__dirname, "..", "screenshots", "real");
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const problems = [];

async function newPage(browser, name) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: "pt-BR" });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => problems.push(`${name}: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() === "error" && !/youtube|ERR_|Failed to load resource|dzcdn|deezer/i.test(m.text())) problems.push(`${name} console: ${m.text()}`);
  });
  page.name = name;
  return page;
}

const shots = new Set();
async function shot(page, name) {
  if (shots.has(name)) return;
  shots.add(name);
  await page.screenshot({ path: path.join(OUT, `${name}.png`) });
}

/** Faz uma jogada se for a vez deste celular. Devolve true se agiu. */
async function act(page) {
  if (await page.getByText("Fim de jogo", { exact: true }).count()) return false;
  if (await page.locator(".reveal-year").count()) {
    await shot(page, `revelacao-${page.name}`);
    const next = page.getByRole("button", { name: /Próxima música/ });
    if (await next.count()) { await next.click().catch(() => {}); return true; }
    return false;
  }
  const status = (await page.locator(".status").innerText().catch(() => "")) || "";
  if (/Sua vez/.test(status) && (await page.locator(".slot:not([disabled])").count())) {
    await shot(page, `sua-vez-${page.name}`);
    await page.locator(".slot:not([disabled])").first().click();
    const confirmBtn = page.getByRole("button", { name: "Confirmar posição" });
    if (await confirmBtn.count()) { await confirmBtn.click(); return true; }
  }
  return false;
}

async function main() {
  // Teste local: fala direto com o servidor, sem proxy de rede no meio.
  const args = ["--no-proxy-server"];
  // HOST_MAP=nome: simula abrir o site por um endereço que não é localhost (como no celular).
  if (process.env.HOST_MAP) args.push(`--host-resolver-rules=MAP ${process.env.HOST_MAP} 127.0.0.1`);
  const browser = await chromium.launch({ args });
  const dj = await newPage(browser, "dj");
  await dj.goto(BASE);
  await dj.getByRole("link", { name: "Criar sala" }).click();
  await dj.getByText("quem cria a sala vira o DJ").waitFor();
  await shot(dj, "00-aviso-dj");
  await dj.getByRole("button", { name: "Entendi, continuar" }).click();
  await dj.getByLabel("Seu apelido").fill("Koji");
  await dj.getByRole("button", { name: "Criar sala" }).click();
  await dj.waitForURL(/\/s\//, { timeout: 15000 });
  await dj.getByRole("heading", { name: "Configurar a partida" }).waitFor({ timeout: 15000 });
  for (let i = 0; i < 7; i++) { await dj.getByRole("button", { name: "Diminuir Cartas para vencer" }).click(); await sleep(120); }
  await shot(dj, "01-configurar");
  await dj.getByRole("button", { name: "Pronto, chamar o pessoal" }).click();
  await dj.getByRole("heading", { name: "Entrem na sala" }).waitFor();
  const code = dj.url().match(/\/s\/([A-Z]+)/i)[1];
  console.log("sala", code);

  const friends = [];
  for (const nick of ["Ana", "Bia"]) {
    const p = await newPage(browser, nick.toLowerCase());
    await p.goto(`${BASE}/s/${code}`);
    await p.getByLabel("Seu apelido").fill(nick);
    await p.locator("form button[type=submit]").click();
    friends.push(p);
  }
  await dj.getByText("Bia").first().waitFor({ timeout: 15000 });
  await sleep(500);
  await shot(dj, "02-sala-de-espera");
  // Passar o DJ para a Ana e devolver para o Koji.
  await dj.getByText("Ana").first().waitFor({ timeout: 15000 });
  await dj.locator(".lobby-player", { hasText: "Ana" }).getByRole("button", { name: "Passar o DJ" }).click();
  await dj.locator(".lobby-player", { hasText: "Ana" }).getByRole("button", { name: "Passar o DJ" }).first().click();
  await friends[0].getByRole("button", { name: "Começar a partida" }).waitFor({ timeout: 15000 });
  await friends[0].locator(".lobby-player", { hasText: "Koji" }).getByRole("button", { name: "Passar o DJ" }).click();
  await friends[0].locator(".lobby-player", { hasText: "Koji" }).getByRole("button", { name: "Passar o DJ" }).first().click();
  await dj.getByRole("button", { name: "Começar a partida" }).waitFor({ timeout: 15000 });
  console.log("passagem de DJ ok");
  await dj.getByRole("button", { name: "Começar a partida" }).click();

  const pages = [dj, ...friends];
  const t0 = Date.now();
  let ended = false;
  while (Date.now() - t0 < 300000) {
    for (const p of pages) await act(p);
    if (await dj.getByText("Fim de jogo", { exact: true }).count()) { ended = true; break; }
    if (await dj.locator(".dj-panel, [class*=dj]").count()) await shot(dj, "03-painel-dj");
    await sleep(400);
  }
  await sleep(1000);
  for (const p of pages) await shot(p, `04-fim-${p.name}`);
  const allEnded = await Promise.all(pages.map((p) => p.getByText("Fim de jogo", { exact: true }).count()));
  console.log("fim no DJ:", ended, "· fim em todos:", allEnded.every((n) => n > 0), "·", Math.round((Date.now() - t0) / 1000), "s");
  await browser.close();
  if (problems.length) console.log("PROBLEMAS:\n" + problems.join("\n"));
  if (!ended || !allEnded.every((n) => n > 0) || problems.length) process.exit(1);
}

main().catch((e) => { console.error(e); process.exit(1); });
