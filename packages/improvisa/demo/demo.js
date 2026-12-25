// Demonstração do Improvisa: o motor do jogo (engine.js, o mesmo do servidor) roda aqui no navegador.
// A TV e os celulares são só "janelas" para o mesmo estado; bots jogam no lugar dos outros.
import { CHAT, SLIDE_LIMITS, apply, createGame, currentTask, genreById, missingPlayers, tick } from "./engine.js";

const TIMINGS = { ratingMs: 20000, genreVoteMs: 12000, rouletteMs: 4500, writingFirstMs: 50000, writingMs: 35000, lastCallMs: 8000, introMs: 4500, slideMs: 16000, minSlideMs: 2500, ghostColdMs: 8000 };
const SEATS = [
  { id: "p1", nickname: "Você", avatar: "🦊" },
  { id: "p2", nickname: "Beto", avatar: "🐙" },
  { id: "p3", nickname: "Cris", avatar: "🐼" },
  { id: "p4", nickname: "Dani", avatar: "🦄" },
];
const SLIDE_EMOJIS = ["🕷️", "🚀", "🍕", "🦖", "🎸", "🧙", "🐶", "🌋", "🤖", "👻", "🏆", "🎈"];
const BOT_CHAT = ["kkkkkk", "boa!", "explica melhor isso aí", "quem escreveu esse slide?", "tô passando mal 😂", "continua, continua", "plot twist!", "foi de propósito?"];

const $ = (s) => document.querySelector(s);
const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const rand = (a, b) => a + Math.random() * (b - a);
const pick = (list) => list[Math.floor(Math.random() * list.length)];
const secs = (ms) => Math.max(0, Math.ceil(ms / 1000));
const person = (id) => game.room.players.find((p) => p.id === id);

let game;
let selected = "p1";
const auto = new Set(["p2", "p3", "p4"]);
const toasts = {};
const myVote = {};
const draft = {};
const botTimers = {};
const chaosAt = {};
const cache = { tv: null, phone: null, tabs: null };

/* ------------------------------ jogo ------------------------------ */

function newGame() {
  game = createGame({ code: "DEMO", seed: (Date.now() ^ (Math.random() * 1e9)) | 0, timings: TIMINGS });
  const now = Date.now();
  game = apply(game, { type: "tv", connected: true }, now).state;
  for (const s of SEATS) game = apply(game, { type: "join", playerId: s.id, nickname: s.nickname, avatar: s.avatar }, now).state;
  for (const k of Object.keys(botTimers)) delete botTimers[k];
  for (const k of Object.keys(myVote)) delete myVote[k];
  for (const k of Object.keys(draft)) delete draft[k];
  for (const k of Object.keys(ratingDraft)) delete ratingDraft[k];
  cache.tv = cache.phone = null;
  seenFeed = 0;
  render();
}

function dispatch(action) {
  const r = apply(game, action, Date.now());
  if (r.error) {
    toasts[action.playerId] = { msg: r.error.message, until: Date.now() + 3500 };
    render();
    return false;
  }
  game = r.state;
  render();
  return true;
}

/* ------------------------------ bots ------------------------------ */

function due(key, min, max) {
  const now = Date.now();
  if (botTimers[key] === undefined) botTimers[key] = now + rand(min, max);
  return now >= botTimers[key];
}

function botSlide(task) {
  const genre = genreById(game.room.genre.id);
  let h = 0;
  for (const c of task.deckOwnerId + genre.id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const story = genre.stories[h % genre.stories.length];
  const slide = story.slides[[0, 1, 2, 4, 5][Math.min(task.round, 5) - 1]] ?? story.slides[0];
  return { title: slide.title, caption: slide.caption, emoji: slide.emoji };
}

function botStep() {
  const room = game.room;
  for (const id of auto) {
    switch (room.phase) {
      case "lobby":
        if (!room.ready.includes(id) && due(`${id}:ready`, 800, 3500)) dispatch({ type: "ready", playerId: id, ready: true });
        break;
      case "genreVote":
        if (!room.genreVote.voted.includes(id) && due(`${id}:vote`, 1000, 7000)) dispatch({ type: "vote", playerId: id, genreId: pick(room.genreVote.options).id });
        break;
      case "writing": {
        const task = currentTask(game, id);
        if (task && !room.writing.submitted.includes(id) && due(`${id}:w${task.round}`, 4000, 20000)) {
          const s = botSlide(task);
          dispatch({ type: "submit", playerId: id, ...s });
        }
        break;
      }
      case "rating": {
        const r = room.rating;
        if (r && id !== r.presenterId && !r.voted.includes(id) && due(`${id}:rate${r.deckIndex}`, 2500, 9000)) dispatch({ type: "rate", playerId: id, stars: 3 + Math.floor(Math.random() * 3), bestSlide: Math.floor(Math.random() * r.slides.length), pivotOk: Math.random() < 0.65 });
        break;
      }
      case "presenting": {
        const p = room.presentation;
        if (!p?.slide) break;
        const k = `${p.deckIndex}-${p.slideIndex}`;
        if (id === p.assistantId && p.presenterId !== id && due(`${id}:next${k}`, 6000, 11000)) dispatch({ type: "next", playerId: id });
        if (id !== p.presenterId && due(`${id}:chat${k}`, 3500, 12000)) {
          dispatch(Math.random() < 0.55 ? { type: "react", playerId: id, emoji: pick(CHAT.reactions) } : { type: "chat", playerId: id, text: pick(BOT_CHAT) });
          delete botTimers[`${id}:chat${k}`];
          botTimers[`${id}:chat${k}`] = Date.now() + rand(4000, 12000);
        }
        break;
      }
    }
  }
}

/* ------------------------------ montagem ------------------------------ */

function mount(slot, el, v) {
  const cur = cache[slot];
  if (!cur || cur.key !== v.key) {
    el.innerHTML = v.html;
    cache[slot] = { key: v.key };
  }
  v.update?.(el);
}

function renderTabs() {
  const key = selected + [...auto].join();
  if (cache.tabs === key) return;
  cache.tabs = key;
  $("#tabs").innerHTML = SEATS.map(
    (s) =>
      `<div class="tab" role="tab" aria-selected="${s.id === selected}" data-act="tab" data-id="${s.id}"><span>${s.avatar} ${esc(s.nickname)}</span>${
        s.id === "p1" ? "" : `<label><input type="checkbox" data-act="auto" data-id="${s.id}" ${auto.has(s.id) ? "checked" : ""}> 🤖</label>`
      }</div>`,
  ).join("");
}

function render() {
  if (!game) return;
  renderTabs();
  mount("tv", $("#tv"), tvView(game.room));
  mount("phone", $("#phone"), phoneView(game.room, selected));
}

function setCountdowns(el, room) {
  const now = Date.now();
  el.querySelectorAll("[data-count]").forEach((n) => {
    const t = n.dataset.count === "phase" ? room.phaseEndsAt : room.presentation?.[n.dataset.count];
    n.textContent = t ? `${secs(t - now)}s` : "";
  });
}

/* ------------------------------ TV ------------------------------ */

let seenFeed = 0;

function tvView(room) {
  const wrap = (inner) => `<div class="tv-center">${inner}</div>`;
  switch (room.phase) {
    case "lobby":
      return {
        key: "tv-lobby",
        html: wrap(`<h2>🎤 Improvisa</h2><div class="tv-code">${room.code}</div><p class="tv-sub">Na vida real aqui aparece o QR code para entrar pelo celular.</p><div class="tv-people" id="tv-people"></div><p class="tv-sub" id="tv-need"></p>`),
        update(el) {
          el.querySelector("#tv-people").innerHTML = room.players.map((p) => `<div class="tv-person">${p.avatar} ${esc(p.nickname)} <span class="ok">${room.ready.includes(p.id) ? "✔" : "…"}</span></div>`).join("");
          const miss = missingPlayers(room);
          el.querySelector("#tv-need").textContent = miss > 0 ? `Faltam ${miss} para começar` : "Quando todos estiverem prontos, a partida começa!";
        },
      };
    case "genreVote":
      return {
        key: "tv-vote",
        html: wrap(`<h2>🗳️ Que tipo de apresentação vai ser?</h2><p class="tv-timer-n" data-count="phase"></p><div class="tv-opts">${room.genreVote.options.map((o) => `<div class="tv-opt"><span class="e">${o.emoji}</span><b>${esc(o.name)}</b>${esc(genreById(o.id)?.blurb ?? "")}</div>`).join("")}</div><p class="tv-sub" id="tv-voted"></p>`),
        update(el) {
          setCountdowns(el, room);
          el.querySelector("#tv-voted").textContent = `${room.genreVote.voted.length} de ${room.players.length} já votaram`;
        },
      };
    case "roulette":
      return {
        key: "tv-roulette",
        html: wrap(`<h2>🎰 Sorteando o gênero…</h2><div class="tv-win" id="tv-win"></div><h2 id="tv-wname"></h2>`),
        update(el) {
          const left = room.phaseEndsAt - Date.now();
          const c = room.roulette.candidates;
          const win = c.find((x) => x.id === room.roulette.winnerId);
          el.querySelector("#tv-win").textContent = left > 2200 ? c[Math.floor(Date.now() / 140) % c.length].emoji : win.emoji;
          el.querySelector("#tv-wname").textContent = left > 2200 ? "" : win.name;
        },
      };
    case "writing":
      return {
        key: `tv-writing-${room.writing.round}`,
        html: wrap(`<h2>✍️ Criando os slides <small>(${room.writing.round} de ${room.writing.rounds})</small></h2><p class="tv-timer-n" data-count="phase"></p><div class="tv-people" id="tv-people"></div><p class="tv-sub" id="tv-sub"></p>`),
        update(el) {
          setCountdowns(el, room);
          el.querySelector("#tv-people").innerHTML = room.players.map((p) => `<div class="tv-person">${p.avatar} ${esc(p.nickname)} <span class="ok">${room.writing.submitted.includes(p.id) ? "✔" : "✏️"}</span></div>`).join("");
          el.querySelector("#tv-sub").textContent = room.writing.lastCall ? "⏰ Última chamada: quem falta tem poucos segundos!" : "Cada um escreve um slide para a apresentação de outra pessoa. Não espie!";
        },
      };
    case "intro": {
      const p = room.presentation;
      return {
        key: `tv-intro-${p.deckIndex}`,
        html: wrap(`<h2>Apresentação ${p.deckIndex + 1} de ${p.decks}</h2><div class="tv-people"><div class="tv-person">🎤 ${person(p.presenterId).avatar} ${esc(person(p.presenterId).nickname)}</div><div class="tv-person">🖱️ ${person(p.assistantId).avatar} ${esc(person(p.assistantId).nickname)}</div></div><p class="tv-sub">Quem apresenta nunca viu os slides. O assistente passa quando a pessoa pedir. Gênero: ${esc(room.genre.emoji)} ${esc(room.genre.name)}</p>`),
      };
    }
    case "presenting": {
      const p = room.presentation;
      const s = p.slide;
      return {
        key: `tv-pres-${p.deckIndex}-${p.slideIndex}`,
        html: `<div class="tv-show"><div class="tv-slide"><span class="e">${esc(s?.emoji)}</span><h2 class="t">${esc(s?.title)}</h2>${s?.caption ? `<p class="c">${esc(s.caption)}</p>` : ""}</div><div class="live"><div class="live-pin" hidden></div><ul class="live-lines"></ul></div><div class="tv-timer"><i></i></div><div class="tv-bar"><span>🎤 <b>${esc(person(p.presenterId).nickname)}</b></span><span>🖱️ ${esc(person(p.assistantId).nickname)}</span><span>Slide ${p.slideIndex + 1}/${p.slideCount}${s ? ` · feito por ${esc(person(s.authorId)?.nickname)}` : ""}</span><span id="tv-skip"></span></div></div>`,
        update(el) {
          const now = Date.now();
          const pr = room.presentation;
          el.querySelector(".tv-timer i").style.width = `${Math.max(0, Math.min(1, (pr.slideEndsAt - now) / pr.slideMs)) * 100}%`;
          el.querySelector("#tv-skip").textContent = `⏭ ${pr.skipVotes.length}/${pr.skipNeeded}`;
          liveOverlay(el, room, now);
        },
      };
    }
    case "rating": {
      const r = room.rating;
      const pr = person(r.presenterId);
      return {
        key: `tv-rating-${r.deckIndex}`,
        html: wrap(`<h2>⭐ Dê estrelas para ${pr.avatar} ${esc(pr.nickname)}! <small data-count="phase"></small></h2><ol class="strip">${r.slides.map((sl, i) => `<li class="${i === r.pivotSlide ? "pivot" : ""}"><span class="e">${esc(sl.emoji)}</span><b>${esc(sl.title)}</b><small>✍️ ${esc(person(sl.authorId)?.nickname)}</small>${i === r.pivotSlide ? `<em>🌀 virada para ${esc(r.pivot)}</em>` : ""}</li>`).join("")}</ol><p class="tv-sub" id="tv-rated"></p>`),
        update(el) {
          setCountdowns(el, room);
          el.querySelector("#tv-rated").textContent = `${room.rating.voted.length} de ${room.players.length - 1} já avaliaram. Olhem o celular!`;
        },
      };
    }
    default: {
      const res = room.results;
      const nm = (id) => person(id);
      const medals = ["🥇", "🥈", "🥉"];
      const top = res.ranking[0];
      const award = (title, main, sub) => `<div class="award"><small>${title}</small><b>${main}</b><span>${sub}</span></div>`;
      return {
        key: "tv-ended",
        html: `<div class="tv-center results"><h2>🏆 Resultado da noite</h2><div class="awards">${award("Melhor apresentação", top?.votes ? `${nm(top.presenterId).avatar} ${esc(nm(top.presenterId).nickname)}` : "—", top?.votes ? `${top.avg.toFixed(1)} ★` : "")}${award("Melhor slide", res.bestSlide ? `${esc(res.bestSlide.slide.emoji)} ${esc(res.bestSlide.slide.title)}` : "—", res.bestSlide ? `✍️ ${esc(nm(res.bestSlide.slide.authorId)?.nickname)} · ${res.bestSlide.picks} votos` : "")}${award("Melhor virada", res.bestPivot ? `🌀 ${esc(res.bestPivot.destination)}` : "—", res.bestPivot ? `✍️ ${esc(nm(res.bestPivot.slide.authorId)?.nickname)} · ${res.bestPivot.yes} “colou”` : "")}</div><ol class="rank">${res.ranking.map((r, k) => `<li>${medals[k] ?? "🎤"} ${nm(r.presenterId).avatar} ${esc(nm(r.presenterId).nickname)} <b>${r.votes ? r.avg.toFixed(1) + " ★" : "—"}</b></li>`).join("")}</ol><section class="chain" id="chain"></section><button class="btn" data-act="restart-demo">Jogar de novo</button></div>`,
        update(el) {
          const i = Math.floor(Date.now() / 9000) % res.chains.length;
          const box = el.querySelector("#chain");
          if (box.dataset.i === String(i)) return;
          box.dataset.i = String(i);
          const c = res.chains[i];
          box.innerHTML = `<h3>🔗 A corrente de ${nm(c.ownerId).avatar} ${esc(nm(c.ownerId).nickname)}: <i>${esc(c.theme)}</i> → 🌀 <i>${esc(c.pivot)}</i></h3><ol class="strip small">${c.slides.map((sl, k) => `<li class="${k === c.pivotSlide ? "pivot" : ""}"><span class="e">${esc(sl.emoji)}</span><b>${esc(sl.title)}</b><small>✍️ ${esc(nm(sl.authorId)?.nickname)}</small></li>`).join("")}</ol>`;
        },
      };
    }
  }
}

function liveOverlay(el, room, now) {
  const live = el.querySelector(".live");
  const pin = live.querySelector(".live-pin");
  const pr = room.presentation;
  if (pr.pinned && now < pr.pinned.until) {
    pin.hidden = false;
    pin.innerHTML = `📌 <b>${esc(pr.pinned.by)}</b> perguntou: ${esc(pr.pinned.text)}`;
  } else pin.hidden = true;
  const lines = room.feed.filter((f) => ["chat", "ghost", "system"].includes(f.kind) && now - f.at < 16000).slice(-6);
  const sig = lines.map((l) => l.id).join();
  const ul = live.querySelector(".live-lines");
  if (ul.dataset.sig !== sig) {
    ul.dataset.sig = sig;
    ul.innerHTML = lines.map((m) => `<li class="live-msg live-k-${m.kind}"><span>${esc(m.avatar)}</span><b>${esc(m.name)}</b><span>${esc(m.text)}</span></li>`).join("");
  }
  for (const f of room.feed) {
    if (f.id <= seenFeed) continue;
    if (now - f.at > 4000) continue;
    if (f.kind === "reaction") spawn(live, "live-react", f.text, `left:${72 + ((f.id * 37) % 24)}%`);
    if (f.kind === "rain") for (let i = 0; i < 16; i++) spawn(live, "live-rain", f.text, `left:${(i * 6.4 + ((f.id * 13) % 7)) % 98}%;animation-delay:${(i % 8) * 140}ms;animation-duration:${2200 + ((i * 211) % 1400)}ms`);
  }
  seenFeed = Math.max(seenFeed, ...room.feed.map((f) => f.id), 0);
}

function spawn(live, cls, text, style) {
  const s = document.createElement("span");
  s.className = cls;
  s.style.cssText = style;
  s.textContent = text;
  s.addEventListener("animationend", () => s.remove());
  live.appendChild(s);
  setTimeout(() => s.remove(), 6000);
}

/* ------------------------------ celular ------------------------------ */

function phoneView(room, pid) {
  const me = person(pid);
  const head = `<div class="me"><span class="a">${me.avatar}</span> ${esc(me.nickname)} <span class="hint" style="margin:0 0 0 auto">sala DEMO</span></div>`;
  const body = (inner) => `${head}<div class="toast" id="toast" hidden></div>${inner}`;
  const finish = (update) => (el) => {
    const t = toasts[pid];
    const box = el.querySelector("#toast");
    if (t && Date.now() < t.until) {
      box.hidden = false;
      box.textContent = t.msg;
    } else box.hidden = true;
    setCountdowns(el, room);
    update?.(el);
  };
  switch (room.phase) {
    case "lobby": {
      const ready = room.ready.includes(pid);
      return {
        key: `${pid}|lobby|${ready}`,
        html: body(`<div class="card"><h3>Sala de espera</h3><p class="hint" id="need"></p><button class="btn btn-big ${ready ? "btn-on" : ""}" data-act="ready" data-val="${!ready}">${ready ? "✔ Pronto! (toque para desfazer)" : "Estou pronto"}</button></div>`),
        update: finish((el) => {
          const miss = missingPlayers(room);
          el.querySelector("#need").textContent = miss > 0 ? `Faltam ${miss} jogador(es).` : "A partida começa quando todos estiverem prontos.";
        }),
      };
    }
    case "genreVote": {
      const voted = room.genreVote.voted.includes(pid);
      return {
        key: `${pid}|vote|${voted}|${myVote[pid] ?? ""}`,
        html: body(`<div class="card"><h3>🗳️ Vote no gênero <span data-count="phase"></span></h3><div class="opts">${room.genreVote.options.map((o) => `<button class="opt" data-act="vote" data-id="${o.id}" aria-pressed="${myVote[pid] === o.id}">${o.emoji} <b>${esc(o.name)}</b><small>${esc(genreById(o.id)?.blurb ?? "")}</small></button>`).join("")}</div></div>`),
        update: finish(),
      };
    }
    case "roulette":
      return { key: `${pid}|roulette`, html: body(`<div class="card big"><span class="e">🎰</span>Olhe para a TV: sorteando o gênero!</div>`), update: finish() };
    case "writing":
      return writingView(room, pid, body, finish);
    case "intro": {
      const p = room.presentation;
      const role = p.presenterId === pid ? "presenter" : p.assistantId === pid ? "assistant" : "audience";
      const text = { presenter: "🎤 Você vai apresentar! Você nunca viu esses slides: improvise!", assistant: `🖱️ Você é o assistente: passe os slides quando ${esc(person(p.presenterId).nickname)} pedir.`, audience: `👀 Plateia! ${esc(person(p.presenterId).nickname)} vai apresentar. Reaja pelo chat!` }[role];
      return { key: `${pid}|intro|${p.deckIndex}`, html: body(`<div class="card big"><span class="e">📺</span>${text}</div>`), update: finish() };
    }
    case "presenting":
      return presentingView(room, pid, body, finish);
    case "rating":
      return ratingView(room, pid, body, finish);
    default: {
      const res = room.results;
      const rank = res.ranking.findIndex((x) => x.presenterId === pid);
      const mine = res.chains.find((c) => c.ownerId === pid);
      const medal = ["🥇", "🥈", "🥉"][rank] ?? "🎤";
      const mineHtml = mine ? `<div class="card"><h3>🔗 Quem escreveu o quê na sua apresentação</h3><p class="hint">Tema: <b>${esc(mine.theme)}</b> · virada para <b>${esc(mine.pivot)}</b></p><ol class="chainlist">${mine.slides.map((sl, i) => `<li>${esc(sl.emoji)} <b>${esc(sl.title)}</b> <small>· ${esc(person(sl.authorId)?.nickname)}</small> ${i === mine.pivotSlide ? "🌀" : ""}</li>`).join("")}</ol></div>` : "";
      return { key: `${pid}|ended`, html: body(`<div class="card big"><span class="e">🎉</span>Fim da partida! Olhe os resultados na TV.</div>${rank >= 0 ? `<div class="card"><h3>${medal} Sua apresentação: ${res.ranking[rank].votes ? res.ranking[rank].avg.toFixed(1) + " ★" : "sem votos"}</h3></div>` : ""}${mineHtml}<button class="btn btn-big" data-act="restart">Jogar de novo</button>`), update: finish() };
    }
  }
}

function writingView(room, pid, body, finish) {
  const w = room.writing;
  const task = currentTask(game, pid);
  const sent = w.submitted.includes(pid);
  if (sent || !task)
    return { key: `${pid}|w|${w.round}|sent`, html: body(`<div class="card big"><span class="e">✅</span>Slide entregue! Esperando os outros <span id="n"></span></div>`), update: finish((el) => (el.querySelector("#n").textContent = `(${w.submitted.length}/${room.players.length})`)) };
  const d = (draft[pid] = draft[pid]?.round === task.round ? draft[pid] : { round: task.round, title: "", caption: "", emoji: "🕷️", idea: "" });
  const hint = { open: "Escreva o primeiro slide do tema.", continue: "Continue a história, aproximando-se aos poucos de outro assunto…", pivot: "Tem que virar agora, mas com lógica (ou com uma falsa lógica bem convincente).", close: "🏁 Último slide: feche a apresentação com uma surpresa!" }[task.step];
  return {
    key: `${pid}|w|${w.round}|open`,
    html: body(`<div class="card"><h3>✍️ Slide ${task.round} de ${task.rounds} <span style="float:right" data-count="phase"></span></h3>
      <p class="hint">Você está fazendo um slide para a apresentação de ${esc(person(task.deckOwnerId).avatar)} <b>${esc(person(task.deckOwnerId).nickname)}</b>. Segredo: a pessoa não sabe de nada!</p>
      <div class="banner" id="last" hidden>⏰ Última chamada! Entregue logo.</div>
      ${task.theme ? `<div class="prompt">Comece falando de: <b>${esc(task.theme)}</b><br><small>Gênero: ${esc(task.genre.emoji)} ${esc(task.genre.name)}</small></div>` : ""}
      ${task.previous ? `<div class="prev"><small>Slide anterior</small><div class="e">${esc(task.previous.emoji)}</div><b>${esc(task.previous.title)}</b><div>${esc(task.previous.caption)}</div></div>` : ""}
      ${task.pivot ? `<div class="prompt pivot">🌀 É a hora da virada! Leve a história até: <b>${esc(task.pivot)}</b><br><small>Faça uma ponte esperta com o slide anterior.</small></div>` : ""}
      <p class="hint">${hint}</p>
      <button class="btn" data-act="idea" type="button">💡 Me dá uma ideia</button><div class="idea" id="idea" ${d.idea ? "" : "hidden"}>${esc(d.idea)}</div>
      <label class="f" for="t">Título do slide</label><input class="in" id="t" data-draft="title" maxlength="${SLIDE_LIMITS.title}" value="${esc(d.title)}" placeholder="Ex.: Teias de aranha" autocomplete="off">
      <label class="f" for="c">Frase curta (opcional)</label><input class="in" id="c" data-draft="caption" maxlength="${SLIDE_LIMITS.caption}" value="${esc(d.caption)}" placeholder="Ex.: Elas tecem em 30 minutos" autocomplete="off">
      <label class="f">Figura</label><div class="emojis">${SLIDE_EMOJIS.map((e) => `<button type="button" data-act="emoji" data-e="${e}" aria-pressed="${d.emoji === e}">${e}</button>`).join("")}</div>
      <p class="hint">👀 O que você escrever aparece na TV para todo mundo. Mantenha leve!</p>
      <button class="btn btn-big" data-act="submit" id="go">Entregar slide</button></div>`),
    update: finish((el) => {
      el.querySelector("#last").hidden = !w.lastCall;
      el.querySelector("#go").disabled = !el.querySelector("#t").value.trim();
    }),
  };
}

const ratingDraft = {};

function ratingView(room, pid, body, finish) {
  const r = room.rating;
  const pr = person(r.presenterId);
  if (pid === r.presenterId)
    return { key: `${pid}|rating|presenter`, html: body(`<div class="card big"><span class="e">👏</span>Você mandou bem! A plateia está dando estrelas.<p class="hint" id="n"></p></div>`), update: finish((el) => (el.querySelector("#n").textContent = `${room.rating.voted.length} avaliações até agora`)) };
  const d = (ratingDraft[pid + r.deckIndex] ??= { stars: 0, best: null, pivot: null });
  return {
    key: `${pid}|rating|${r.deckIndex}`,
    html: body(`<div class="card"><h3>⭐ Como foi ${pr.avatar} ${esc(pr.nickname)}? <span style="float:right" data-count="phase"></span></h3>
      <div class="stars" id="stars">${[1, 2, 3, 4, 5].map((n) => `<button type="button" data-act="star" data-n="${n}" aria-label="${n} estrelas">★</button>`).join("")}</div>
      <p class="hint">Qual foi o melhor slide?</p><div class="opts" id="best">${r.slides.map((sl, i) => `<button class="opt" data-act="best" data-i="${i}" aria-pressed="false">${esc(sl.emoji)} <b>${esc(sl.title)}</b><small>✍️ ${esc(person(sl.authorId)?.nickname)}</small></button>`).join("")}</div>
      <p class="hint">🌀 A virada para <b>${esc(r.pivot)}</b> colou?</p>
      <div class="row"><button class="btn" data-act="pivot" data-v="true" id="pv1">👍 Colou</button><button class="btn" data-act="pivot" data-v="false" id="pv0">👎 Forçou</button></div><br>
      <button class="btn btn-big" data-act="rate" id="go" disabled>Enviar avaliação</button></div>`),
    update: finish((el) => {
      el.querySelectorAll("#stars button").forEach((b) => b.classList.toggle("on", Number(b.dataset.n) <= d.stars));
      el.querySelectorAll("#best .opt").forEach((b) => b.setAttribute("aria-pressed", String(d.best === Number(b.dataset.i))));
      el.querySelector("#pv1").classList.toggle("btn-on", d.pivot === true);
      el.querySelector("#pv0").classList.toggle("btn-on", d.pivot === false);
      const go = el.querySelector("#go");
      go.disabled = d.stars === 0;
      go.textContent = room.rating.voted.includes(pid) ? "✔ Enviado (toque para atualizar)" : "Enviar avaliação";
    }),
  };
}

function presentingView(room, pid, body, finish) {
  const p = room.presentation;
  const role = p.presenterId === pid ? "presenter" : p.assistantId === pid ? "assistant" : "audience";
  const chat = `<div class="card"><h3>💬 Chat da live</h3><div class="reacts">${CHAT.reactions.map((e) => `<button data-act="react" data-e="${e}" aria-label="Reagir ${e}">${e}</button>`).join("")}</div><div class="row"><input class="in" id="msg" maxlength="${CHAT.textMax}" placeholder="Mande uma mensagem pra TV…" autocomplete="off"><button class="btn" data-act="chat">Enviar</button></div><p class="hint">Caos da plateia <span id="cool"></span></p><div class="stack"><button class="btn" data-act="chaos" data-kind="pin">📌 Fixar pergunta</button><button class="btn" data-act="chaos" data-kind="rain">🌧️ Chuva de emojis</button><button class="btn" data-act="chaos" data-kind="back" id="back">⏪ Voltar slide</button></div></div>`;
  const parts = {
    presenter: `<div class="card big"><span class="e">🎤</span><b>Apresente!</b><br>Olhe para a TV e fale sobre o slide. Peça “próximo!” ao assistente quando quiser avançar.<p class="hint" id="pos"></p></div>`,
    assistant: `<div class="card"><h3>🖱️ Você é o assistente</h3><p class="hint">Passe o slide quando ${esc(person(p.presenterId).nickname)} pedir.</p><button class="btn btn-big btn-go" data-act="next" id="next">Próximo slide ▶</button><p class="hint" id="pos"></p></div>${chat}`,
    audience: `<div class="card"><h3>👀 Plateia</h3><p class="hint">${esc(person(p.presenterId).nickname)} está apresentando. Olhe para a TV!</p><button class="btn btn-big" data-act="skip" id="skip">⏭ Pular este slide</button><p class="hint" id="skips" style="text-align:center"></p></div>${chat}`,
  };
  return {
    key: `${pid}|p|${role}|${p.deckIndex}`,
    html: body(parts[role]),
    update: finish((el) => {
      const pr = room.presentation;
      const early = pr.canAdvanceAt && Date.now() < pr.canAdvanceAt;
      const set = (sel, fn) => el.querySelector(sel) && fn(el.querySelector(sel));
      set("#pos", (n) => (n.textContent = `Slide ${pr.slideIndex + 1} de ${pr.slideCount}`));
      set("#next", (n) => (n.disabled = early));
      set("#skip", (n) => {
        n.disabled = early || pr.skipVotes.includes(pid);
        n.textContent = pr.skipVotes.includes(pid) ? "⏭ Voto enviado" : "⏭ Pular este slide";
      });
      set("#skips", (n) => (n.textContent = `${pr.skipVotes.length} de ${pr.skipNeeded} votos para pular`));
      const cooling = Date.now() < (chaosAt[pid] ?? 0);
      el.querySelectorAll('[data-act="chaos"]').forEach((b) => (b.disabled = cooling || (b.dataset.kind === "back" && pr.slideIndex === 0)));
      set("#cool", (n) => (n.textContent = cooling ? "(esperando um pouco…)" : ""));
    }),
  };
}

/* ------------------------------ eventos ------------------------------ */

document.addEventListener("click", (e) => {
  const t = e.target.closest("[data-act]");
  if (!t || t.tagName === "INPUT") return;
  const pid = selected;
  const act = t.dataset.act;
  if (act === "tab") {
    selected = t.dataset.id;
    cache.tabs = null;
    cache.phone = null;
    render();
  } else if (act === "ready") dispatch({ type: "ready", playerId: pid, ready: t.dataset.val === "true" });
  else if (act === "vote") {
    myVote[pid] = t.dataset.id;
    cache.phone = null;
    dispatch({ type: "vote", playerId: pid, genreId: t.dataset.id });
  } else if (act === "emoji") {
    draft[pid].emoji = t.dataset.e;
    t.parentElement.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b === t)));
  } else if (act === "idea") {
    const twists = genreById(game.room.genre.id).twists;
    const d = draft[pid];
    d.idea = `💡 ${pick(twists)}`;
    const box = $("#idea");
    box.hidden = false;
    box.textContent = d.idea;
  } else if (act === "submit") {
    const d = draft[pid];
    dispatch({ type: "submit", playerId: pid, title: d.title, caption: d.caption, emoji: d.emoji });
  } else if (act === "react") dispatch({ type: "react", playerId: pid, emoji: t.dataset.e });
  else if (act === "chat") sendChat(pid);
  else if (act === "chaos") {
    if (dispatch({ type: "chaos", playerId: pid, kind: t.dataset.kind })) chaosAt[pid] = Date.now() + 15000;
  } else if (act === "next") dispatch({ type: "next", playerId: pid });
  else if (act === "skip") dispatch({ type: "skip", playerId: pid });
  else if (act === "star") ratingDraft[pid + game.room.rating.deckIndex].stars = Number(t.dataset.n);
  else if (act === "best") {
    const d = ratingDraft[pid + game.room.rating.deckIndex];
    d.best = d.best === Number(t.dataset.i) ? null : Number(t.dataset.i);
  } else if (act === "pivot") {
    const d = ratingDraft[pid + game.room.rating.deckIndex];
    const v = t.dataset.v === "true";
    d.pivot = d.pivot === v ? null : v;
  } else if (act === "rate") {
    const d = ratingDraft[pid + game.room.rating.deckIndex];
    dispatch({ type: "rate", playerId: pid, stars: d.stars, bestSlide: d.best, pivotOk: d.pivot });
  } else if (act === "restart") dispatch({ type: "restart", playerId: pid });
  else if (act === "restart-demo") dispatch({ type: "restart", playerId: "p1" });
});

function sendChat(pid) {
  const input = $("#msg");
  if (!input || !input.value.trim()) return;
  if (dispatch({ type: "chat", playerId: pid, text: input.value })) {
    const again = $("#msg");
    if (again) again.value = "";
  }
}

document.addEventListener("input", (e) => {
  const k = e.target.dataset?.draft;
  if (k && draft[selected]) {
    draft[selected][k] = e.target.value;
    const go = $("#go");
    if (go) go.disabled = !$("#t").value.trim();
  }
});

document.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && e.target.id === "msg") sendChat(selected);
});

document.addEventListener("change", (e) => {
  if (e.target.dataset?.act === "auto") {
    const id = e.target.dataset.id;
    if (e.target.checked) auto.add(id);
    else auto.delete(id);
    cache.tabs = null;
    render();
  }
});

$("#restart").addEventListener("click", newGame);
$("#how").addEventListener("click", () => $("#howto").showModal());

newGame();
setInterval(() => {
  game = tick(game, Date.now()).state;
  botStep();
  render();
}, 250);
