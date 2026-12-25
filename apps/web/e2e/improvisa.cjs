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
const shots = new Set();
async function shot(page, name) {
  if (shots.has(name)) return;
  shots.add(name);
  await page.screenshot({ path: path.join(OUT, `${name}.png`) });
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
  await tv.getByText(/Esperando .* ficar pronto/).waitFor({ timeout: 10000 });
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

  // Um quarto celular entra e sai: some da TV
  const extra = await (await ctx({ viewport: { width: 390, height: 844 }, isMobile: true })).newPage();
  watch(extra, "cel-Dani");
  await extra.goto(`${BASE}/improvisa/p/${code}`);
  await extra.getByLabel(/apelido/i).first().fill("Dani");
  await extra.getByRole("button", { name: /Entrar/ }).click();
  await extra.getByText("você está dentro").waitFor({ timeout: 15000 });
  await tv.waitForFunction(() => document.querySelectorAll(".tv-pname").length === 4, null, { timeout: 8000 });
  await extra.getByRole("button", { name: "Sair" }).click();
  await tv.waitForFunction(() => document.querySelectorAll(".tv-pname").length === 3, null, { timeout: 8000 });
  check(true, "quem sai some da TV");

  // ---- Partida completa ----
  const allPhones = (fn) => Promise.all(phones.map((p, i) => fn(p, i)));
  await allPhones((p) => p.getByRole("button", { name: /Estou pronto/ }).click());
  await tv.getByText("Qual gênero de apresentação?").waitFor({ timeout: 10000 });
  await shot(tv, "tv-votacao");
  await shot(phones[0], "cel-votacao");
  await allPhones((p) => p.locator(".imp-genre").first().click());
  await tv.getByText("Sorteando o gênero…").waitFor({ timeout: 10000 });
  await shot(tv, "tv-roleta");
  await tv.locator(".tv-big-on").waitFor({ timeout: 15000 });
  await shot(tv, "tv-roleta-resultado");
  check(true, "votação e roleta");

  await tv.getByText(/Criando os slides/).waitFor({ timeout: 15000 });
  const ROUNDS = 5;
  for (let round = 1; round <= ROUNDS; round++) {
    await allPhones((p) => p.getByLabel("Título do slide").waitFor({ timeout: 20000 }));
    if (round === 1) {
      await shot(phones[0], "cel-escrever-1");
      await shot(tv, "tv-escrevendo");
    }
    if (round === 2) {
      await shot(phones[0], "cel-escrever-2");
      check((await phones[0].locator(".imp-prev").count()) === 1, "rodada 2 mostra o slide anterior");
    }
    if (round === 4) {
      await shot(phones[0], "cel-virada");
      check((await phones[0].locator(".imp-prompt-pivot").count()) === 1, "rodada 4 pede a virada para o destino sorteado");
    }
    if (round === 5) check((await phones[0].getByText(/Último slide/).count()) === 1, "rodada 5 pede o fecho");
    if (round === 1) {
      // botão de ideia
      await phones[0].getByRole("button", { name: /Me dá uma ideia/ }).click();
    }
    await allPhones(async (p, i) => {
      await p.getByLabel("Título do slide").fill(round === 1 ? `Teias ${i}` : `Virada ${round} de ${i}`);
      await p.getByLabel(/Frase curta/).fill(round === 1 ? "elas tecem rápido" : "e ninguém esperava");
      await p.getByRole("button", { name: "Entregar slide" }).click();
    });
  }
  await tv.getByText("Quem apresenta").waitFor({ timeout: 20000 });
  await shot(tv, "tv-abertura");
  await shot(phones[0], "cel-abertura");
  await tv.locator(".tv-slide-title").waitFor({ timeout: 20000 });
  await shot(tv, "tv-slide");
  check(/Teias/.test(await tv.locator(".tv-slide-title").innerText()), "TV mostra o primeiro slide");

  const findBy = async (name) => {
    for (const p of phones) if (await p.getByRole("button", { name }).count()) return p;
    return null;
  };
  for (let deck = 0; deck < 3; deck++) {
    await tv.locator(".tv-slide-title", { hasText: /Teias/ }).waitFor({ timeout: 20000 });
    await sleep(300);
    const assistant = await findBy(/Próximo slide/);
    check(!!assistant, `apresentação ${deck + 1}: tem um assistente`);
    if (deck === 0) {
      await shot(assistant, "cel-assistente");
      await shot(await findBy(/Pular este slide/), "cel-plateia");
    }
    if (deck === 0) {
      // chat da live: mensagem, reação, pergunta fixada e chuva de emojis aparecem na TV
      const fan = await findBy(/Pular este slide/);
      await fan.getByLabel("Mensagem do chat").fill("Que apresentação é essa?!");
      await fan.getByRole("button", { name: "Enviar" }).click();
      await tv.locator(".live-msg", { hasText: "Que apresentação é essa" }).waitFor({ timeout: 5000 });
      check(true, "mensagem do chat aparece na TV");
      await sleep(1400); // intervalo mínimo entre mensagens do mesmo jogador
      await fan.getByRole("button", { name: "Reagir 🔥" }).click();
      await tv.locator(".live-react", { hasText: "🔥" }).first().waitFor({ timeout: 5000 });
      check(true, "reação sobe na TV");
      await fan.getByRole("button", { name: /Fixar pergunta/ }).click();
      await tv.locator(".live-pin").waitFor({ timeout: 5000 });
      check(true, "pergunta fixada aparece no alto da TV");
      await shot(tv, "tv-chat");
      await shot(fan, "cel-chat");
    }
    for (let slide = 1; slide < ROUNDS; slide++) {
      await assistant.getByRole("button", { name: /Próximo slide/ }).click(); // espera o tempo mínimo do slide sozinho
      await tv.locator(".tv-slide-title", { hasText: new RegExp(`Virada ${slide + 1}`) }).waitFor({ timeout: 10000 });
      if (deck === 0 && slide === 1) await shot(tv, "tv-slide-2");
    }
    if (deck === 0) {
      // último slide: a plateia pula por maioria (2 de 2)
      for (const p of phones) {
        const b = p.getByRole("button", { name: /Pular este slide/ });
        if (await b.count()) await b.click();
      }
    } else {
      await assistant.getByRole("button", { name: /Próximo slide/ }).click();
    }
    // a plateia avalia a apresentação (todos votando, a avaliação fecha antes do prazo)
    await tv.getByText(/Dê estrelas para/).waitFor({ timeout: 20000 });
    if (deck === 0) await shot(tv, "tv-avaliacao");
    let rated = 0;
    // espera todos os celulares desenharem a avaliação antes de votar (a última avaliação fecha a fase)
    await Promise.all(phones.map((p) => p.locator('[role="radio"], :text("Você mandou bem")').first().waitFor({ timeout: 10000 })));
    for (const p of phones) {
      const star = p.getByRole("radio", { name: `${4 + (deck % 2)} estrelas` });
      if (await star.count()) {
        await star.click();
        if (deck === 0) await shot(p, "cel-avaliacao");
        await p.getByRole("button", { name: "Enviar avaliação" }).click();
        rated++;
      }
    }
    check(rated === 2, `apresentação ${deck + 1}: a plateia (2 pessoas) avaliou`);
    if (deck < 2) await tv.getByText(`Apresentação ${deck + 2} de 3`).waitFor({ timeout: 20000 });
  }
  await tv.getByText("Resultado da noite").waitFor({ timeout: 15000 });
  await tv.getByText("Melhor apresentação").waitFor();
  await tv.getByText(/A corrente de/).waitFor();
  check(true, "TV mostra prêmios e a revelação da corrente");
  await shot(tv, "tv-resultado");
  await shot(tv, "tv-fim");
  check(true, "três apresentações, passando por assistente e por votação de pular");
  await phones[1].getByRole("button", { name: /Jogar de novo/ }).click();
  await tv.getByText(/Peguem o celular/).waitFor({ timeout: 8000 });
  check((await tv.locator(".tv-pname").count()) === 3, "jogar de novo volta ao lobby com os mesmos jogadores");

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
