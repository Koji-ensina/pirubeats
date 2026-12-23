# Improvisa: pesquisa de mecânica e análise do jogo atual

Agente 1 de 5. Somente pesquisa e análise; nenhum código foi alterado.
Base analisada: commit `c209e90` (M1). Data da pesquisa: 2026-12-23.

> **Limitações da pesquisa (leia primeiro).** O ambiente bloqueou o acesso direto (WebFetch) a `youtube.com`, `plusai.com`, `jackboxgames.com` e `wikipedia.org` (erro de DNS: hosts fora da lista de rede permitida). Só consegui usar o **WebSearch**, que devolve resumos, não as páginas inteiras.
> - **O vídeo do Manual do Mundo (https://youtube.com/shorts/Tn0w5A2Dp_I) NÃO foi lido.** A busca por "Manual do Mundo + Iberê Thenório + apresentação surpresa" também não achou nada sobre esse quadro. Para o vídeo ser considerado, é preciso liberar `youtube.com` na rede da sessão ou o usuário colar o que acontece nele.
> - Tudo marcado **[busca]** vem de um resumo do WebSearch. Tudo marcado **[memória]** é conhecimento prévio meu, não confirmado agora: trate como hipótese a validar.

---

## 1. Como o jogo funciona hoje (regras reais, lidas no código)

Fontes no repositório: `docs/IMPROVISA.md`, `packages/improvisa/src/{game,types,genres,lobby}.ts`, `apps/server/src/ImprovisaRoom.ts`, `apps/web/src/components/improvisa/{TvViews,PhoneViews}.tsx`, `apps/web/src/app/improvisa/improvisa.css`.

### 1.1 Fases e tempos (`DEFAULT_TIMINGS` em `game.ts:23`)

| Fase | Duração | Termina quando |
| --- | --- | --- |
| `lobby` | sem limite | todos os conectados apertam "Estou pronto" (mín. 3, máx. 12) |
| `genreVote` | 20 s | todos votaram ou acabou o tempo |
| `roulette` | 7 s | só o tempo (animação na TV) |
| `writing` | 60 s por rodada | todos os conectados entregaram ou acabou o tempo |
| `intro` | 7 s | só o tempo ("quem apresenta") |
| `presenting` | **sem tempo** (`phaseEndsAt = null`) | assistente aperta "Próximo", ou maioria de votos "pular" |
| `ended` | sem limite | qualquer jogador aperta "Jogar de novo" (volta ao lobby) |

Loop do servidor: `tick` a cada 250 ms (`ImprovisaRoom.ts:93`). Reconexão: 60 s para celular e 120 s para TV (`ImprovisaRoom.ts:162`). Apresentador sem conexão por 20 s perde a vez (`presenterGraceMs`).

### 1.2 Rodadas e decks

- `R = min(n - 1, 4)` rodadas de criação (`startWriting`, `game.ts:202`). Ou seja, **3 jogadores = 2 slides por deck; 4 = 3 slides; 5 ou mais = 4 slides**.
- Cada jogador tem um deck "dono". Na rodada `r`, o jogador na posição `a` escreve para o deck `(a + r) mod n`. Ninguém escreve no próprio deck e todo mundo escreve ao mesmo tempo (corrente paralela, estilo Gartic Phone).
- Rodada 1: o autor recebe o **tema sorteado** do gênero. Rodadas seguintes: vê **só o slide anterior** (`currentTask`, `game.ts:144`).
- Slide = título (40 caracteres) + frase opcional (90) + 1 emoji escolhido entre 24 fixos no celular (`EMOJIS` em `PhoneViews.tsx`). O servidor aceita até 4 caracteres de emoji, mas a interface só oferece os 24.
- Quem não entrega recebe o slide-curinga "… / (ficou sem ideia) / 🤷" (`placeholder`, `game.ts:213`).
- A "virada" de assunto **só existe como texto de dica no celular**: nas rodadas intermediárias aparece "Continue a história… e de repente faça ela virar para outro assunto! 🌀" e no último slide "Último slide: feche a história com uma surpresa!". Não há tema-alvo, nem rodada designada para virar, nem ligação com o conteúdo (`PhoneViews.tsx`, linha do `imp-hint`).

### 1.3 Papéis

- **Apresentador:** o dono do deck, na ordem sorteada (`deckOrder`, embaralhada em `endRound`). Todos apresentam uma vez. Só vê os slides na TV; o celular dele mostra um texto de incentivo e nenhum botão.
- **Assistente:** sorteado entre os outros conectados (`beginIntro`, `game.ts:239`). Só ele pode passar o slide (`next`). Se ele cair, é sorteado outro. **O `IMPROVISA.md` diz "sorteados ou votados"; o código só sorteia.**
- **Plateia:** todos os demais. Única ação: botão "Pular este slide" (`skip`). A maioria simples dos elegíveis (`floor(n_elegíveis/2)+1`, não conta o apresentador) pula o slide. Pode votar a qualquer momento, inclusive no primeiro instante.
- **Sem host:** a TV só cria a sala e não tem poder.

### 1.4 O que é secreto

- O servidor envia a cada autor **só a própria tarefa** e à sala **só o slide da vez** (`PublicRoomState.presentation.slide`). Há teste automático de vazamento (`apps/server/src/improvisa.test.ts`).
- Os votos de gênero mostram **quem** votou, não **em quê** (`genreVote.voted`); depois da roleta a contagem é pública.
- O apresentador não sabe o tema do próprio deck. Durante a criação, a TV só mostra quem já entregou.
- O autor de cada slide fica **visível na TV** durante a apresentação ("feito por X", `TvPresenting`).

### 1.5 Pontuação e fim

**Não existe pontuação, voto de qualidade nem resultado.** Ao acabar o último deck aparece "Fim da apresentação" com a ordem dos apresentadores (`TvEnded`). Chat da live, reações e resultado (estrelas, melhor virada) estão nos marcos M2/M3 e ainda não existem.

---

## 2. O que jogos parecidos fazem

### 2.1 PowerPoint Karaoke / Battledeck

- Um apresentador sobe ao palco e apresenta um deck que nunca viu, de forma convincente. A plateia escolhe a melhor apresentação ao final. As regras dos slides são "pouco rígidas" **[busca]**.
- **Tempo:** um guia cita que os slides avançam sozinhos a cada **20 segundos**; outro sugere **3 a 5 minutos por apresentação**, e a rodada pode acabar quando o deck acaba ou por limite de tempo **[busca]**.
- **Formato clássico Battledeck [memória]:** 5 minutos, ~20 slides, avanço automático (ritmo "Ignite": 15 s por slide). O apresentador **não controla** o avanço. Isso cria o aperto que gera graça.
- Variantes citadas: dois times que montam uma narrativa com slides absurdos, o "PowerPoint Taboo" (lista de palavras proibidas) e uma versão em que cada jogador **insere slides no deck do oponente** para montar o deck final **[busca]**. Esta última é quase o nosso jogo.
- Nome mais usado: Battle Decks em eventos corporativos; PowerPoint Karaoke entre o pessoal de improviso **[busca]**.
- Lição: o que faz graça é a **tensão do ritmo** (avanço que não espera) e a **coragem de defender o absurdo**, não o conteúdo dos slides.

### 2.2 Jackbox "Talking Points" (Party Pack 7) — é praticamente o mesmo jogo

- Jogadores fazem discursos curtos sobre slides que não viram **[busca]**.
- Cada apresentador tem um **assistente que escolhe os slides e o título**. O apresentador não controla os slides, mas pode **rabiscar no slide atual** para ilustrar a fala **[busca]**.
- O resto da sala **vota em tempo real** enquanto a pessoa fala; há interrupções por tarefas paralelas **[busca]**. Três rodadas, a terceira com prompt de três respostas **[busca]**. Duração de ~20 minutos no total **[busca]**; fontes divergem sobre o tempo de cada fala.
- **[memória]** O jogo comporta 3 a 8 jogadores, cada um prepara slides para o outro durante a rodada de escrita e a plateia (até 10.000) joga por meio do modo "audiência". Não confirmei esses números agora.
- Lição principal: **plateia sempre com algo a fazer** (votar, reagir, interromper). No nosso jogo a plateia só tem o botão de "pular".

### 2.3 Gartic Phone / Telestrations (corrente)

- Gartic Phone: escrever frase, desenhar, adivinhar, e no fim **todo mundo vê a corrente inteira revelada** em sequência; o host configura tempo por desenho e número de jogadores; há modos como Normal, Animação, Crowd (plateia), Knock-Off, Complement, Score, Speedrun **[busca]**. Guias sugerem 6 a 12 jogadores para uma sessão hospedada **[busca]**.
- Telestrations: 4 a 8 jogadores, ~30 minutos, cronômetro de 60 s por turno **[busca]**; pontuação opcional (muita gente joga sem pontos) **[busca]**.
- Lição: o prazer da corrente está na **revelação do que deu errado/bom** e na ausência de pressão de pontos. Dois pontos que nos faltam: (1) revelar quem escreveu o quê no fim; (2) um modo "sem pontos" funciona.

### 2.4 Manual do Mundo / Iberê Thenório

Não consegui ler o vídeo nem encontrar o quadro (ver aviso no topo). Qualquer comparação com ele fica pendente.

### 2.5 Outros "slide show party games"

A busca só trouxe variantes de PowerPoint Karaoke (ver 2.1). Não encontrei outros jogos específicos para citar. Ideia a verificar: apps de "Slide Show" de festa com baralho de slides prontos **[sem fonte]**.

---

## 3. Comparação

### (a) O que o nosso jogo já faz bem

1. **Corrente paralela:** todo mundo escreve ao mesmo tempo e ninguém escreve no próprio deck. Isso evita fila de espera na criação, ao contrário do Telestrations em papel.
2. **Segredo garantido pelo servidor** (só o slide da vez sai), com teste automático. Isso é raro em protótipos e protege a graça central.
3. **Assistente que passa os slides** (mecânica real do Talking Points) divide a atenção do apresentador, que não é sozinho no palco.
4. **TV como âncora sem host**: ninguém precisa "administrar" a sala. Reconexão por token funciona (celular 60 s, TV 120 s).
5. **Tratamento de quedas:** o jogo não trava se alguém some (`allSubmitted` só conta conectados; apresentador ausente perde a vez; assistente ausente é re-sorteado).
6. **Fases curtas e claras** com contagem regressiva sincronizada pelo relógio do servidor (`clockOffset`).
7. **Dica de "virar o assunto"** presente no celular, que é exatamente o tempero do jogo.
8. **Temas prontos por gênero** removem a página em branco para quem começa a corrente.

### (b) O que está ruim, faltando ou arriscado

**Ritmo e duração**
- **Deck curtíssimo com poucos jogadores.** Com 3 jogadores cada deck tem 2 slides: apresentação de ~30 s. Com 4, três slides. É o caso mais provável de uso na sala (3 a 5 amigos). `R = min(n-1, 4)` em `startWriting`.
- **Duração com muita gente fica longa e a maioria fica ociosa.** Com 12 jogadores são 12 apresentações seguidas; quem apresenta por último espera muito sem ter o que fazer além de "pular". Não há teto de apresentações nem tempo-limite da partida.
- **Apresentação sem relógio.** `phaseEndsAt = null` em `presenting`: nada impede que um slide dure 3 minutos nem que o assistente passe tudo em 3 segundos. Não há ritmo imposto (o oposto do Battledeck).
- **Rodada de escrita espera o mais lento.** Uma pessoa distraída segura todos por até 60 s (`allSubmitted`). Não há fechamento antecipado.

**Justiça**
- **Slide-curinga "ficou sem ideia"** vira piada ou buraco no deck do apresentador por falha de outro jogador.
- **Temas repetem com 9 ou mais jogadores:** só há 8 temas por gênero e `themes[i % themes.length]` repete (`startWriting`, `game.ts:201`). Dois apresentadores recebem o mesmo tema inicial.
- **Ordem de apresentação e posição na corrente:** o primeiro a apresentar não sofre nada de injusto, mas quem escreve a rodada final sempre "fecha". Não há rotação de papel.
- **Skip pode ser usado para sabotar:** a plateia pode pular todos os slides desde o primeiro segundo, e o assistente pode passá-los sem dar tempo de ler (nenhuma permanência mínima).
- **Quem apresenta é o dono do deck:** se o deck for fraco, a pessoa sofre sem recurso. Não há "socorro" nem curinga para o apresentador.

**Regras confusas**
- A virada é só um texto; **não há tema-alvo**, então quem escreve o slide 2 de 4 não sabe se deve virar já ou esperar. O resultado costuma ser corrente sem virada (todo mundo "continua" o assunto) ou três viradas seguidas (sem coerência).
- O papel de "assistente" é explicado em três lugares diferentes, mas o apresentador **não recebe instrução do que fazer** (só "improvise").
- Documentação e código divergem: `IMPROVISA.md` diz "sorteados ou votados", o código só sorteia.
- O botão "Pular" tem sentido ambíguo: pula um slide inteiro (e, no último, encerra o deck). A plateia não entende por que não tem como reagir de forma positiva.

**Jogadores ociosos**
- **Depois de entregar o slide**, o jogador só vê "esperando" (até 60 s por rodada).
- **Durante as apresentações** a plateia só tem "pular". Não existem reações, chat ou votos (M2 ainda não construído). O Talking Points mostra que uma plateia sem função desanima rápido.
- **Sem placar e sem resultado:** não há razão para torcer. O Telestrations dispensa pontos, mas tem a revelação final da corrente; nós não temos nem isso.

**Apresentador sem ajuda**
- O celular do apresentador mostra só texto motivacional. Não há dica de "tom" (como em gêneros: terror, pitch), nem contagem de slides restantes na tela dele, nem desafio opcional (ex.: sotaque).
- O gênero escolhido não aparece na tela de apresentação (`TvPresenting` mostra só slide e barra), então o apresentador pode esquecer o contexto.
- Os 7 s de `intro` não têm contagem "3-2-1" nem separação clara entre "você está pronto?" e "valendo".

**Conteúdo ofensivo e trolagem**
- **Nenhum filtro:** texto livre de 40 + 90 caracteres, apelidos livres, e o servidor só limpa caracteres de controle (`cleanText`, `cleanNickname`). Não há botão de denunciar ou ocultar.
- O jogo é feito para zoar um amigo específico (você sabe de quem é o deck): risco de bullying sobre aparência, relacionamentos etc. A TV é pública na sala (pode haver crianças, parentes).
- O autor aparece na TV ("feito por X"). Isso desencoraja o pior, mas expõe o autor se o slide for mal recebido.
- Não há limite de taxa nem proteção contra spam de `skip`/`next` (o servidor ignora duplicatas de `skip`, mas `next` do assistente não tem intervalo mínimo).

**Mínimo e máximo de jogadores**
- Mínimo 3 funciona tecnicamente, mas dá a pior experiência (decks de 2 slides, apenas 1 outra pessoa para ser plateia: com 3 jogadores a maioria para pular é 2/2).
- Máximo 12 conflita com a duração (ver acima); com 12 também só cabem 8 temas.
- Entrada tardia bloqueada (`game_started`): quem chega depois do início fica de fora sem fila. Quem cai no meio só volta com o mesmo token.

**TV em vários tamanhos**
- Tipografia usa `clamp()` em `vw`, bom para 1080p+; mas `tv-slide-emoji` com `clamp(6rem, 22vw, 20rem)` e título `7vw` **dependem só da largura**: em TV 4:3, janela baixa ou barra do navegador, emoji + título + frase + rodapé podem estourar a altura. Falta usar `vh` (`min(22vw, 30vh)`).
- Texto cinza claro (`#5b4668` na frase) sobre fundo do slide pode perder contraste de longe. Não consegui renderizar a TV neste ambiente; **é uma suspeita, não testada.**
- Sem modo "tela cheia" ou orientação para quem usa Chromecast/TV com overscan (margens de segurança).

**Outros riscos técnicos**
- O servidor guarda tudo em memória; no plano gratuito do Render a sala some se ele dormir (15 min parado). Em partida longa com TV bloqueada isso pode apagar o jogo.
- O formulário do celular perde o texto digitado se a página recarregar (estado local `useState`).
- Só 24 emojis fixos limitam o humor; `cleanEmoji` aceita qualquer coisa, a interface não permite.

---

## 4. Tempos sugeridos

Base: Battledeck/PowerPoint karaoke com **20 s por slide** e apresentações de **~2 a 5 min [busca]**; Telestrations com **60 s** por turno **[busca]**; Talking Points **~20 min** por partida inteira **[busca]**.

| Item | Hoje | Sugestão | Justificativa |
| --- | --- | --- | --- |
| Votação de gênero | 20 s | 15 s (fecha antes se todos votam) | já fecha cedo; só afia o ritmo |
| Roleta | 7 s | 5 s | animação já resolve antes |
| Escrita, 1ª rodada | 60 s | 60 s | precisa ler o tema e pensar |
| Escrita, demais rodadas | 60 s | **40 a 45 s**, com fechamento antecipado (10 s de contagem quando faltar 1 ou 2 jogadores, ou ao chegar em 80% das entregas) | texto é mais rápido que desenho; reduz espera e ociosidade |
| Slides por deck | 2 a 4 | **mínimo 5** (4 a 6) | 20 s x 5 = ~100 s de apresentação |
| Tempo por slide na TV | sem limite | **20 s automático**, com o assistente podendo adiantar após 5 s e a plateia podendo "estender" +10 s uma vez | ritmo de Battledeck; mantém o aperto |
| Apresentação (deck) | ~30 s a 2 min | **1,5 a 2,5 min** | cabe 10 a 15 min de partida com 5 a 6 jogadores |
| Intro | 7 s | 5 s + contagem "3, 2, 1" | foca a atenção |
| Fim do deck | corta direto | 6 a 10 s de votação/reação | dá um fecho e pontuação |
| Partida total | sem teto | **alvo 15 a 25 min** (Talking Points ~20 min); teto de apresentações por partida (ex.: no máximo 6, ou todos se n ≤ 6) | evita ociosidade da última pessoa |

Estimativa com 5 jogadores e as sugestões: 15 + 5 + 60 + 4x45 + 5x(5 + 100 + 8) ≈ **14 min**. Com 8 jogadores, se todos apresentam: **~22 min**. Com 12: ~33 min, daí o teto.

---

## 5. Lista priorizada de correções e ideias

### P0 — corrigem a graça central ou uma falha séria

1. **Ter um slide "virada" de verdade.** Adicionar a cada tema uma lista de viradas (`pivots`) e sortear uma por deck, mostrando ao autor da rodada de virada: "Agora vire para: Homem-Aranha" (ex.: Aracnídeos → Homem-Aranha). Antes e depois da virada, os autores continuam a história.
   - `packages/improvisa/src/genres.ts`: trocar `themes: string[]` por `{ theme: string; pivots: string[] }[]` (ou um mapa tema → viradas).
   - `packages/improvisa/src/game.ts`: guardar `pivot` em `Deck`; incluir `pivot: string | null` em `WritingTask` (`types.ts`) quando `round === pivotRound` (ex.: `ceil(rounds / 2) + 1` ou a rodada 3 de 5).
   - `apps/web/src/components/improvisa/PhoneViews.tsx` (`PhoneWriting`): mostrar o alvo da virada em destaque e trocar as dicas genéricas do `imp-hint`.
2. **Mais slides por deck, também com poucos jogadores.** Trocar `R = min(n-1, 4)` por um número fixo (ex.: 5, ou `clamp(n+1, 5, 6)`) e usar um deslocamento que nunca caia no próprio deck: na rodada `r` o autor `a` escreve para `(a + 1 + ((r - 1) mod (n - 1))) mod n`. Em `n = 3` o deck recebe autores alternados A, B, A, B, A.
   - `game.ts`: `startWriting` (valor de `R`), `currentTask` (`(a + w.round) % n`) e `endRound` (mesma conta; hoje há duas cópias da fórmula, centralizar numa função `deckFor(a, round, n)`).
   - Ajustar o texto "ninguém vê mais de um slide do mesmo deck" no `IMPROVISA.md` e os testes em `game.test.ts` que assumem `R = min(n-1, 4)`.
3. **Relógio e ritmo na apresentação.** Slide com tempo (20 s) e barra de progresso na TV; avanço automático; assistente pode adiantar depois de 5 s.
   - `types.ts`: `PresentationPublic.slideEndsAt: number`.
   - `game.ts`: `Timings.slideMs`, `Timings.minSlideMs`; `startSlides`/`advanceSlide` definem o prazo; `tick` avança quando vence (hoje `presenting` tem `phaseEndsAt = null`); `apply "next"` recusa antes de `minSlideMs`.
   - `TvViews.tsx` (`TvPresenting`): barra de tempo e contagem; `PhoneViews.tsx`: botão do assistente com contagem.
4. **Reações da plateia + voto no fim do deck** (antecipa parte do M2/M3): botões 😂 🔥 👏 💀 durante a fala e estrelas 1 a 5 ou um único "melhor slide / melhor virada" no fim. Dá função à plateia e um resultado ao jogo.
   - `types.ts`: `ClientMessages.react` e `ClientMessages.rate`; `game.ts` guarda contagens por deck; `TvViews.tsx` mostra reações subindo e uma tela de resultado; `PhoneViews.tsx` (`PhonePresenting`) ganha os botões.
   - Sem isso, o jogo não tem final nem motivo de torcida.
5. **Proteção básica de conteúdo.** Lista curta de palavras impedidas em apelido e slide (ofensas graves), botão discreto de "ocultar slide" para qualquer jogador (conta como voto de pular, mostra "[slide oculto]"), e aviso na tela de entrada ("o que você escrever aparece na TV para todo mundo").
   - `lobby.ts` (`cleanNickname`) e `game.ts` (`cleanText`) para o filtro; novo filtro em arquivo próprio `packages/improvisa/src/moderation.ts` (puro, testável); `JoinForm.tsx` para o aviso.

### P1 — melhoram bastante a experiência

6. **Corrigir temas repetidos** com 9 a 12 jogadores: completar com temas de outros gêneros ou aumentar a lista para 12 ou mais por gênero (`genres.ts`; `startWriting` em `game.ts:201`).
7. **Fechamento antecipado da escrita:** quando faltarem 1 ou 2 entregas, ou 80% já entregaram, iniciar 10 s de contagem (`game.ts`: `allSubmitted`, novo campo `Timings.lastCallMs`; `PhoneViews.tsx` e `TvViews.tsx` mostram "últimos 10 s").
8. **Slide-curinga melhor:** em vez de "ficou sem ideia", sortear um slide genérico divertido de uma lista (`placeholder` em `game.ts:213`), marcando o autor ausente só na TV ("falhou, mas o jogo continua").
9. **Teto de apresentações por partida** (ex.: 6) com sorteio de quem apresenta; os decks restantes viram "bônus lido no final" ou ficam para o "Jogar de novo" (`beginIntro`/`finishDeck` em `game.ts`; `GAME` ganha `maxPresentations`).
10. **Ajuda para o apresentador:** o celular dele mostra o gênero, quantos slides faltam e uma "dica de personagem" opcional sorteada (tom: "como narrador de documentário", "pitch para investidores"); botão "socorro" que pede à plateia 1 reação. `PhoneViews.tsx` (`PhonePresenting` quando `me.id === presenterId`) e `genres.ts` (campo `tone` por gênero). A TV também mostra o gênero na barra (`TvPresenting`).
11. **Plateia útil na criação:** enquanto espera depois de entregar, mostrar "adivinhe de quem será o próximo deck" ou um mini-voto (curtir slide anterior). Mínimo viável: mostrar o slide que acabou de entregar e quem ainda falta (`PhoneWriting`, estado `sent`).
12. **Revelação final da corrente** (estilo Gartic Phone): ao fim de cada deck, mostrar todos os slides em linha com autor ao lado (`TvViews.tsx`, nova tela entre `presenting` e a próxima `intro`, 6 a 10 s). Hoje o autor aparece só durante a fala e some.
13. **Intro com contagem "3, 2, 1"** e sorteio visível do assistente (`TvIntro`; `Timings.introMs`).
14. **Skip com limite:** só pode votar depois de 5 s do slide (evita pular antes de ler); skip no último slide não encerra o deck (precisa do assistente); em `apply "skip"` no `game.ts`.
15. **TV em vários tamanhos:** trocar tamanhos só em `vw` por `min(vw, vh)` nas classes `.tv-slide-emoji`, `.tv-slide-title`, `.tv-slide-caption` (`improvisa.css:164-167`); testar em 1366x768, 1920x1080, 4K e 4:3; margem de segurança de 3 a 5% para TVs com overscan; revisar contraste da legenda `#5b4668`.

### P2 — desejáveis

16. **Mais de 24 emojis** (campo de busca ou teclado do celular; `PhoneViews.tsx`, `EMOJIS`) e depois imagens (M4).
17. **Salvar rascunho** do slide enquanto o jogador digita (localStorage) para sobreviver a recarga (`PhoneWriting`).
18. **Entrada tardia como plateia:** quem chega depois de começar entra só para reagir/votar (`lobby.ts` `addPlayer` bloqueia hoje com `game_started`; criar papel `spectator` em `types.ts`).
19. **Desafios opcionais do apresentador** estilo PowerPoint Taboo: lista de palavras proibidas ou sotaque, ligados a bônus de reação.
20. **Alinhar documentação:** corrigir "sorteados ou votados" em `docs/IMPROVISA.md` (ou implementar a votação do assistente) e atualizar a tabela de tempos quando os valores mudarem.
21. **Persistência de sala** (o servidor guarda tudo em memória; no Render grátis dorme em 15 min), por exemplo reidratar de um store simples quando a partida for longa.
22. **Verificar o vídeo do Manual do Mundo** assim que `youtube.com` estiver liberado e rever este documento: o usuário o citou como inspiração e não pude confirmar nenhuma mecânica dele.

### Testes a acrescentar (`packages/improvisa/src/game.test.ts`)
- Fórmula `deckFor` para `n = 3, 4, 7, 12` e `R = 5`: ninguém escreve no próprio deck; autores consecutivos de um mesmo deck são diferentes.
- Deck com `R` slides para `n = 3`.
- `tick` avança slide por tempo e `next` antes de `minSlideMs` é recusado.
- Temas distintos para `n` de 9 a 12.
- Filtro de palavras e slide oculto.
- Vazamento: a `pivot` só chega ao autor da rodada correspondente (estender o teste de vazamento em `apps/server/src/improvisa.test.ts`).

---

## 6. Fontes

Consultadas via WebSearch (resumos; páginas inteiras bloqueadas pela rede da sessão):

- Jackbox Games, Talking Points: https://www.jackboxgames.com/talking-points
- Jackbox Games, anúncio do jogo: https://jackboxgames.com/talking-points-is-game-four-in-the-jackbox-party-pack-7
- Jackbox Games, primeira olhada: https://jackboxgames.com/get-your-first-look-at-an-early-version-of-talking-points
- Jackbox Games, modo audiência: https://www.jackboxgames.com/how-audience-play-along-differs-in-each-jackbox-game
- WorthPlaying, review do Party Pack 7: https://worthplaying.com/article/2020/11/11/reviews/122843-pc-review-jackbox-party-pack-7/
- Plus AI, PowerPoint Karaoke: https://plusai.com/blog/powerpoint-karaoke
- SlideLizard, guia de PowerPoint-Karaoke: https://slidelizard.com/en/blog/powerpoint-karaoke-rules-and-free-download
- Wikipédia, PowerPoint karaoke: https://en.wikipedia.com/wiki/PowerPoint_Karaoke
- Medium, PowerPoint Karaoke em menos de 200 palavras: https://medium.com/agile-outside-the-box/powerpoint-karaoke-in-under-200-words-fb4ed934f067
- GenPPT, regras e dicas: https://genppt.com/blog/powerpoint-karaoke-rules-tips-generator
- Medium (Gartic), guia de modos do Gartic Phone: https://medium.com/gartic/the-ultimate-gartic-phone-guide-all-modes-explained-805404f94948
- Medium (Gartic), personalização de partida: https://medium.com/gartic/unlocking-gartic-phone-how-to-fully-customize-your-gartic-phone-match-3c3d67f418de
- The Gamer, modos do Gartic Phone: https://www.thegamer.com/gartic-phone-all-game-modes-ranked/
- Wikipédia, Broken Picture Telephone: https://en.wikipedia.org/wiki/Broken_Picture_Telephone
- Official Game Rules, Telestrations: https://officialgamerules.org/game-rules/telestrations/
- Group Games 101, Telestrations: https://groupgames101.com/telestrations-rules
- Plus AI (pt-BR), Karaokê do PowerPoint: https://plusai.com/br/blog/powerpoint-karaoke

Tentadas e **não lidas**: https://youtube.com/shorts/Tn0w5A2Dp_I (vídeo do Manual do Mundo com Iberê Thenório; host `youtube.com` fora da rede permitida). A busca por esse quadro não retornou nada relevante.

Código lido (repositório): `docs/IMPROVISA.md`; `packages/improvisa/src/{game,types,genres,lobby}.ts`; `apps/server/src/ImprovisaRoom.ts` (só trechos de tick, limites e reconexão); `apps/web/src/components/improvisa/{TvViews,PhoneViews}.tsx`; `apps/web/src/app/improvisa/improvisa.css` (regras `.tv-*`). Não li os testes (`game.test.ts`, `improvisa.test.ts`) nem os demais arquivos de `app/improvisa/**` em detalhe.
