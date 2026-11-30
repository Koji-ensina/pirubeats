# @cronobeat/engine

Regras do Cronobeat como funções puras. Sem rede, sem relógio global, sem `Math.random`: cada chamada recebe `now` (ms) e o gerador pseudoaleatório (mulberry32) vive dentro do estado, semeado na criação. Mesma semente + mesmas ações = mesma partida.

Especificação: [`docs/RULES.md`](../../docs/RULES.md). Este arquivo registra as decisões tomadas onde a especificação é omissa.

## API

```ts
import { createEngine } from "@cronobeat/engine";
import { matchesAnswer } from "@cronobeat/text"; // opcional; padrão: normalização simples

const engine = createEngine({ matchesAnswer });
let state = engine.createGame({ code: "KXQP", seed: 1234, config: { mode: "classic" } });

const r = engine.apply(state, { type: "join", playerId: "p1", nickname: "Ana", avatar: "🦊" }, Date.now());
state = r.state;          // novo objeto (ou o MESMO objeto se nada mudou)
r.effects;                // [{ type: "djPlay", to, command, ... }, { type: "error", to, code, message }, ...]

state = engine.tick(state, Date.now()).state;   // tempos esgotados, troca de DJ, limpeza do lobby
engine.toPublicState(state);                     // PublicRoomState: o que todos podem ver
engine.currentPlay(state);                       // djPlay atual (para reenviar ao DJ)
```

- `GameState` é privado (tem o baralho e a música em jogo). Só JSON simples: pode ser clonado e serializado.
- Ações (`EngineAction`): todas as `ClientMessages` com `playerId`, mais `join`, `disconnect` (caiu), `reconnect` (voltou), `leave` (saiu de vez) e `mediaUnavailable` (o servidor não achou prévia do Deezer).
- `start` recebe as músicas (`songs`): o servidor resolve `config.deckId`.
- Efeitos (`EngineEffect`): `djPlay` (com `deezerId` para o servidor buscar a URL fresca da prévia e `playSeq` para descartar respostas atrasadas), `djStop`, `error`, `guessAck`, `yearReport`, `playback`. O servidor só executa.
- Se a ação é recusada, o estado volta idêntico (mesmo objeto) e vem um efeito `error` para quem enviou. O servidor usa `result.state !== anterior` para decidir se transmite o estado.
- `answer.ts` traz um `matchesAnswer` provisório (sem acento, minúsculas, só letras/números, igualdade). Na integração, injete o de `@cronobeat/text` em `createEngine`.
- `@cronobeat/engine/testkit`: `makeDeck` e `Sim` (partida simulada com relógio) para testes.

## Decisões de regra (onde `RULES.md` é omissa)

**Entrada e lobby**
- O primeiro a entrar é o DJ. Apelido vazio vira "Jogador N"; apelido até 24 caracteres.
- Quem cai no lobby tem 60 s para voltar; depois sai da sala. Saída voluntária no lobby remove na hora. Se o DJ sai, o próximo conectado (na ordem de entrada) vira DJ.
- `configure` aceita: `targetCards` 2–30, `turnSeconds` 5–180, `challengeSeconds` 3–60, `startingTokens` 0–5, `deckId` `[a-z0-9_-]`. Valor fora disso: erro `bad_request` (nada é alterado).
- Entrar com a partida em andamento é permitido: o novo jogador recebe 1 carta inicial e `startingTokens` fichas e vai para o fim da ordem de turnos.
- Ordem de turnos = ordem de entrada (o DJ, criador da sala, começa).

**Baralho**
- No `start` o baralho é filtrado: músicas sem `youtubeId` e sem prévia (`hasPreview` + `deezerId`) são descartadas; nos modos Todos Juntos e Antes ou Depois só ficam as com prévia. Ids repetidos são ignorados. Precisa haver pelo menos `jogadores + 1` músicas (senão `bad_request`).
- Cartas iniciais saem preferindo músicas sem prévia (as com prévia são necessárias na vez do DJ).
- Baralho esgotado = não há música válida para a rodada (inclusive "não há mais músicas com prévia para a vez do DJ"). A partida termina na hora, com o desempate de `RULES.md`.
- Música trocada por `skip`, `skipBroken` ou falta de prévia é descartada (não volta ao baralho).

**Modo Clássico**
- `place` vai para a fase `challenge`; a fase acaba antes do tempo quando não sobra quem possa desafiar (conectado, com ficha, sem ter visto o título, sem ter desafiado) ou não sobra slot livre. Se ninguém pode desafiar, vai direto à revelação.
- Desafios aparecem na fase `challenge` só com `playerId`; o `slot` de cada um só aparece na revelação. `pendingSlot` fica público em `challenge` e `reveal`.
- Vários desafiantes certos (anos iguais permitem mais de um slot certo): leva a carta quem desafiou primeiro.
- O roubo é avaliado contra a linha do tempo do jogador da vez; a carta entra na linha do desafiante na posição certa dele.
- `buy`: `correct: false`, `wonCard: true`, `spentTokens` inclui as 3 fichas; sem fase de desafio.
- Tempo esgotado sem `place`: revelação com erro, sem desafio. Se o jogador da vez está **desconectado** quando o tempo acaba, a vez é pulada sem revelação e sem custo (a música é descartada). Quem está desconectado no começo da rodada é pulado.
- `guess`: só o jogador da vez, nas fases `turn` ou `challenge`; **um palpite por rodada**. Precisa acertar artista **e** título (`RULES.md`). `guessAck.accepted` = acertou os dois (não revela a resposta). A ficha só entra na revelação e respeita o teto de 5 (`earnedToken` = ganhou de fato).
- Quem recebeu `nowPlaying` nesta música (o DJ, nas rodadas de YouTube) fica bloqueado: `challenge`/`guess` → `dj_blocked`. O bloqueio é por música, não por papel: ao trocar a música, recomeça.
- Nunca se manda `nowPlaying` ao DJ quando ele é o jogador da vez.
- Revelação: dura `RULES.revealSeconds` ou até `next` do DJ. A vitória é checada ao **fim** da revelação.

**Modos Todos Juntos e Antes ou Depois**
- Fase `turn` só; sem `activePlayerId`. A rodada termina no tempo ou quando todos os **conectados** responderam.
- Resultados incluem todos os conectados e quem respondeu.
- `skip`, `buy`, `challenge` e `place` (no Antes ou Depois) → `wrong_phase`.
- Palpite: qualquer jogador, um por rodada, só na fase `turn`.
- Antes ou Depois: `referenceYear` sorteado entre `ano-15` e `ano+15`, diferente do ano, entre 1950 e o ano de `now`; se a música for anterior a 1935, o piso de 1950 é relaxado. "before" = a música é anterior ao ano de referência.
- A carta ganha entra na posição certa da linha do tempo de cada um.

**Conexão e DJ**
- `disconnect` marca o jogador como desconectado; ele mantém fichas e linha do tempo e pode voltar enquanto a sala existir (o servidor aceita o `reconnectToken` sem prazo; os 60 s valem para a reconexão automática do Colyseus e para o lobby).
- DJ desconectado nas fases `turn`/`challenge`/`reveal`: o cronômetro para (`phaseEndsAt` some do estado público; o site mostra "pausado" ao ver o DJ com `connected: false`). Ações dos jogadores continuam aceitas; mudanças de fase nesse meio tempo também começam pausadas.
- DJ volta: o cronômetro retoma com o tempo que faltava e ele recebe o `djPlay` atual de novo.
- 60 s sem o DJ: o próximo conectado na ordem de turnos vira DJ e recebe o `djPlay`. Na fase `turn` do Clássico: se a vez era do DJ antigo, ela é pulada; se o novo DJ é o jogador da vez e a música era do YouTube, sorteia outra com prévia (e o cronômetro reinicia); nos outros casos a música continua (com `nowPlaying` se for YouTube, o que bloqueia o novo DJ nesta música). Sem ninguém conectado, nada muda até alguém voltar.
- Saída voluntária (`leave`) do DJ durante a partida: troca imediata, sem esperar 60 s.
- `skipBroken`: só o DJ, só na fase `turn`. `mediaUnavailable` (servidor): só na fase `turn` e só se o `playSeq` bater; na fase `challenge` a rodada segue sem som.

**Outros**
- `reportYear`: qualquer jogador, qualquer fase, mas só para cartas já reveladas (em alguma linha do tempo ou na revelação atual), para não servir de sonda da carta em jogo. Não muda o estado; gera o efeito `yearReport`.
- `playback`: só o DJ; não muda o estado (efeito `playback` para log).
- `rematch`: só o DJ, só na fase `ended`. Volta ao **lobby** com os jogadores conectados, zera cartas e fichas, mantém a configuração (o DJ pode mudar o modo e dar `start` de novo; o site pode mandar `rematch` seguido de `start` para um toque só).
- Vencedor: ao fim da revelação, entre quem tem `>= targetCards`: mais cartas, depois mais fichas, depois quem vem antes na ordem de turnos. Baralho esgotado: mesmo critério entre todos.
- Máximo de 12 jogadores (`room_full`).

## Testes

```bash
npx vitest run packages/engine
```

Cobrem partidas inteiras dos três modos, roubo por desafio, anos iguais, slot inválido, fichas insuficientes, teto de fichas, tempo esgotado, reconexão, pausa e troca do DJ, baralho esgotado, determinismo pela semente e um teste que serializa o estado público em todas as fases procurando artista/título/ano/id da carta em jogo.
