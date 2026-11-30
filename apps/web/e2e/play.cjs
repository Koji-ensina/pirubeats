/* Joga uma partida inteira no modo ?mock=1 e tira prints de cada tela.
 * Uso: BASE=http://localhost:3000 node e2e/play.cjs   (o servidor do site precisa estar rodando) */
const { chromium } = require("playwright");
const path = require("path");
const fs = require("fs");

const BASE = process.env.BASE || "http://localhost:3000";
const OUT = path.join(__dirname, "..", "screenshots");
fs.mkdirSync(OUT, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function newPage(browser) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: "pt-BR" });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => console.log("PAGEERROR", e.message));
  page.on("console", (m) => m.type() === "error" && !/youtube|ERR_|Failed to load resource/.test(m.text()) && console.log("CONSOLE", m.text()));
  return page;
}

async function shot(page, name) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  if (overflow > 0) console.log(`!! rolagem horizontal em ${name}: +${overflow}px`);
  await page.screenshot({ path: path.join(OUT, `${name}.png`) });
  console.log("print", name);
}

async function createRoom(page, url, nick = "Koji") {
  await page.goto(url);
  await page.getByRole("link", { name: "Criar sala" }).click();
  await page.getByLabel("Seu apelido").fill(nick);
  await page.getByRole("button", { name: "Criar sala" }).click();
  await page.waitForURL(/\/s\//);
  await page.getByRole("heading", { name: "Configurar a partida" }).waitFor();
}

async function toLobbyAndStart(page) {
  await page.getByRole("button", { name: "Pronto, chamar o pessoal" }).click();
  await page.getByRole("heading", { name: "Entrem na sala" }).waitFor();
}

async function dragMystery(page) {
  const card = await page.locator(".mystery").boundingBox();
  const slot = await page.locator(".slot:not([disabled])").first().boundingBox();
  if (!card || !slot) return false;
  await page.mouse.move(card.x + card.width / 2, card.y + card.height / 2);
  await page.mouse.down();
  await page.mouse.move(card.x + card.width / 2, card.y + card.height / 2 + 30, { steps: 4 });
  await page.mouse.move(slot.x + slot.width / 2, slot.y + slot.height / 2, { steps: 12 });
  await page.mouse.up();
  return true;
}

async function main() {
  const browser = await chromium.launch();

  /* ---------- Partida clássica completa ---------- */
  const page = await newPage(browser);
  await page.goto(`${BASE}/?mock=1&fast=1`);
  await page.getByRole("heading", { name: /Cronobeat/i }).waitFor();
  await shot(page, "01-inicio");
  await page.getByRole("link", { name: "Criar sala" }).click();
  await page.getByLabel("Seu apelido").fill("Koji");
  await shot(page, "02-entrar-apelido");
  await page.getByRole("button", { name: "Criar sala" }).click();
  await page.getByRole("heading", { name: "Configurar a partida" }).waitFor();
  // partida curta: 3 cartas
  for (let i = 0; i < 7; i++) { await page.getByRole("button", { name: "Diminuir Cartas para vencer" }).click(); await sleep(150); }
  await shot(page, "03-configurar-sala");
  await toLobbyAndStart(page);
  await sleep(2800);
  await shot(page, "04-sala-de-espera");
  await page.getByRole("button", { name: "Começar a partida" }).click();

  const seen = new Set();
  let dragged = false;
  const t0 = Date.now();
  while (Date.now() - t0 < 240000) {
    if (await page.getByText("Fim de jogo", { exact: true }).count()) break;
    const phase = await page.evaluate(() => {
      if (document.querySelector(".reveal-year")) return "reveal";
      if (document.querySelector(".round")) return "round";
      return "other";
    });
    if (phase === "reveal") {
      await sleep(1600);
      if (!seen.has("reveal")) { seen.add("reveal"); await shot(page, "07-revelacao"); }
      const next = page.getByRole("button", { name: /Próxima música/ });
      if (await next.count()) await next.click().catch(() => {});
      await sleep(400);
      continue;
    }
    if (phase === "round") {
      const status = (await page.locator(".status").innerText().catch(() => "")) || "";
      if (/Sua vez/.test(status) && (await page.locator(".mystery-drag").count())) {
        await sleep(600);
        if (!seen.has("turno")) { seen.add("turno"); await shot(page, "05-rodada-sua-vez"); }
        if (!dragged) {
          dragged = await dragMystery(page);
          await sleep(500);
        }
        const confirmBtn = page.getByRole("button", { name: "Confirmar posição" });
        if (!(await confirmBtn.count())) {
          await page.locator(".slot:not([disabled])").nth(1).click().catch(() => page.locator(".slot:not([disabled])").first().click());
        }
        if (!(await confirmBtn.count())) { await sleep(300); continue; }
        if (!seen.has("escolhido")) { seen.add("escolhido"); await shot(page, "06-posicao-escolhida"); }
        await confirmBtn.click();
        await sleep(400);
        continue;
      }
      if (/apostou neste espaço/.test(status)) {
        if (!seen.has("desafio")) {
          seen.add("desafio");
          await shot(page, "08-fase-desafio");
          const free = page.locator(".slot:not([disabled])").first();
          await free.click();
          await page.getByRole("button", { name: /Desafiar/ }).click();
          await sleep(600);
          await shot(page, "09-desafio-enviado");
        }
      } else if (/Vez de/.test(status) && !seen.has("espera")) {
        seen.add("espera");
        await sleep(300);
        await shot(page, "10-vez-de-outro");
      }
    }
    await sleep(500);
  }
  await page.getByText("Fim de jogo", { exact: true }).waitFor({ timeout: 5000 });
  await sleep(1200);
  await shot(page, "11-fim-de-jogo");

  // jogar de novo
  await page.getByRole("button", { name: "Jogar de novo" }).click();
  await page.getByRole("heading", { name: "Entrem na sala" }).waitFor();
  console.log("rematch ok");

  /* ---------- Antes ou Depois ---------- */
  const p2 = await newPage(browser);
  await createRoom(p2, `${BASE}/?mock=1`);
  await p2.getByRole("radio", { name: /Antes ou Depois/ }).click();
  await toLobbyAndStart(p2);
  await sleep(2800);
  await p2.getByRole("button", { name: "Começar a partida" }).click();
  await p2.locator(".ba-year").waitFor();
  await sleep(500);
  await shot(p2, "12-antes-ou-depois");
  await p2.locator(".btn-ba-before").click();
  await p2.locator(".reveal-year").waitFor({ timeout: 20000 });
  await sleep(1500);
  await shot(p2, "13-antes-ou-depois-revelacao");

  /* ---------- Todos Juntos ---------- */
  const p3 = await newPage(browser);
  await createRoom(p3, `${BASE}/?mock=1`);
  await p3.getByRole("radio", { name: /Todos Juntos/ }).click();
  await toLobbyAndStart(p3);
  await sleep(2800);
  await p3.getByRole("button", { name: "Começar a partida" }).click();
  await p3.locator(".mystery-drag").waitFor();
  await sleep(500);
  await p3.locator(".slot:not([disabled])").first().click();
  await shot(p3, "14-todos-juntos");
  await p3.getByRole("button", { name: "Confirmar posição" }).click();
  await sleep(500);
  await shot(p3, "15-todos-juntos-enviado");

  /* ---------- Entrar por link (/s/CODIGO) ---------- */
  const p4 = await newPage(browser);
  await p4.goto(`${BASE}/s/ABCD?mock=1`);
  await p4.getByRole("heading", { name: "Entrar na festa" }).waitFor();
  await p4.getByLabel("Seu apelido").fill("Visitante");
  await shot(p4, "16-entrar-por-link");
  await p4.getByRole("button", { name: "Entrar", exact: true }).click();
  await p4.getByText("Esperando o DJ começar").waitFor();
  await shot(p4, "17-sala-de-espera-convidado");

  /* ---------- Importar playlist ---------- */
  const p5 = await newPage(browser);
  await p5.goto(`${BASE}/importar?mock=1`);
  await p5.getByLabel("Link ou lista").fill("https://www.deezer.com/playlist/123");
  await p5.getByRole("button", { name: "Importar", exact: true }).click();
  await sleep(1200);
  await shot(p5, "18-importar-progresso");
  await p5.getByText("Confira os anos").waitFor({ timeout: 8000 });
  await shot(p5, "19-importar-anos");

  /* ---------- Painel do DJ com YouTube (sem rede: mostra o erro do player) ---------- */
  const p6 = await newPage(browser);
  await createRoom(p6, `${BASE}/?mock=1&yt=1`);
  await toLobbyAndStart(p6);
  await sleep(2800);
  await p6.getByRole("button", { name: "Começar a partida" }).click();
  await p6.locator(".dj-panel").waitFor();
  // a primeira vez é a do DJ (deezer); espera a vez de outro
  await p6.locator(".mystery-drag").waitFor();
  await p6.locator(".slot:not([disabled])").first().click();
  await p6.getByRole("button", { name: "Confirmar posição" }).click();
  await p6.locator(".yt-wrap:not(.yt-hidden)").waitFor({ timeout: 40000 });
  await sleep(1500);
  await shot(p6, "20-painel-dj-youtube");

  await browser.close();
  console.log("OK");
}

main().catch(async (e) => {
  console.error(e);
  process.exit(1);
});
