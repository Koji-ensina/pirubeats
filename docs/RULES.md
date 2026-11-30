# Regras do Cronobeat (MVP)

Especificação que o engine implementa e o site exibe. Constantes em `RULES` e `DEFAULT_CONFIG` (`packages/shared/src/types.ts`).

## Partida

- 2 a 12 jogadores. Quem cria a sala é o DJ e também joga.
- No `start`, cada jogador recebe 1 carta já revelada (sorteada do baralho), que abre a sua linha do tempo, e `startingTokens` fichas (padrão 2, máximo 5).
- O baralho é sorteado sem reposição. Se acabar, a partida termina e vence quem tiver mais cartas (empate: mais fichas; persistindo, quem vem primeiro na ordem de turnos).
- Vence quem chega primeiro a `targetCards` (padrão 10) ao fim de uma revelação. Se mais de um chegar na mesma revelação (modos Todos Juntos e Antes ou Depois), desempata como acima.

## Posição correta

A linha do tempo está em ordem crescente de ano. `slot` vai de 0 (antes de todas) a `timeline.length` (depois de todas). O slot está certo se `ano_anterior <= ano <= ano_seguinte` (anos iguais podem ficar lado a lado, então pode haver mais de um slot certo).

## Fonte do som e o DJ

- Modo Clássico, vez de outro jogador: YouTube, se a música tiver `youtubeId`; senão, prévia do Deezer.
- Modo Clássico, vez do DJ: sempre prévia do Deezer (só sorteia músicas com `hasPreview`).
- Modos Todos Juntos e Antes ou Depois: sempre prévia do Deezer.
- Quando a fonte da rodada é YouTube, o DJ vê o título; nessa rodada ele não pode `challenge` nem `guess` (erro `dj_blocked`).
- `djPlay.nowPlaying` só é enviado quando a fonte é YouTube.

## Modo Clássico

1. Fase `turn` (`turnSeconds`, padrão 30): o jogador da vez envia `place`. Pode também:
   - `skip` (1 ficha): troca a música e reinicia o tempo.
   - `buy` (3 fichas): a carta entra na posição certa sem adivinhar; vai direto para a revelação.
   - `guess` (artista e título): só o jogador da vez. Se acertar os dois, ganha 1 ficha na revelação (até 5). Aceita grafia aproximada (`matchesAnswer`).
   - Se o tempo acabar sem `place`, conta como erro e vai para a revelação sem fase de desafio.
2. Fase `challenge` (`challengeSeconds`, padrão 8): a posição escolhida fica pública (`pendingSlot`). Cada outro jogador pode enviar `challenge` com um slot diferente do escolhido e de outros desafios (1 ficha, gasta na hora; 1 desafio por jogador). O DJ não pode desafiar se a fonte for YouTube. A fase termina no tempo ou quando todos que podem desafiar já desafiaram.
3. Fase `reveal`: todos veem artista, título e ano.
   - Jogador da vez acertou: fica com a carta.
   - Errou e algum desafiante acertou: o desafiante rouba a carta, que entra na linha do tempo DELE, na posição certa.
   - Ninguém acertou: a carta é descartada.
   - A revelação dura `RULES.revealSeconds` ou até o DJ enviar `next`. Então a vez passa ao próximo jogador conectado.

## Modo Todos Juntos

- Todos (inclusive o DJ) posicionam a mesma música ao mesmo tempo na própria linha do tempo, com `place`. Fonte sempre Deezer.
- Todos podem `guess` (acertar artista e título vale 1 ficha).
- A fase termina no tempo ou quando todos posicionaram. Sem desafios nem `skip`/`buy`.
- Cada um que acertou fica com uma cópia da carta. O primeiro a acertar (pela ordem de chegada no servidor) ganha 1 ficha extra.

## Modo Antes ou Depois

- A rodada mostra `referenceYear` (diferente do ano da música, a até 15 anos dela, entre 1950 e o ano atual). Todos respondem `answerBeforeAfter`. Fonte sempre Deezer.
- Quem acerta fica com a carta (a linha do tempo serve de placar). Sem desafios nem fichas por posição; `guess` vale ficha como no Todos Juntos.

## Conexão

- Quem cai tem 60 s para voltar com o `reconnectToken` e retoma tudo (fichas e linha do tempo).
- Jogador desconectado na sua vez: a vez é pulada sem custo.
- DJ desconectado: a rodada pausa (o cronômetro para) até ele voltar, porque o som sai do celular dele. Se não voltar em 60 s, o próximo jogador conectado vira DJ.

## Problemas na música

- `skipBroken` (só DJ): sorteia outra música para a mesma rodada sem custo e reinicia o tempo. Se a música tinha `youtubeAltId` e o problema foi no vídeo principal, o site do DJ tenta o alternativo antes de pedir `skipBroken`.
- `reportYear`: registra a suspeita (o servidor guarda num log); não muda a partida em andamento.
