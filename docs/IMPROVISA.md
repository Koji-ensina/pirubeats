# Improvisa (apresentação surpresa)

Jogo de festa no navegador: um jogador apresenta slides que nunca viu, criados antes pelos amigos (a história começa num tema e "vira" no meio). A plateia reage e manda mensagens que aparecem na TV como o chat de uma live. Vive no mesmo monorepo do Cronobeat, sob `/improvisa`.

## Decisões de design

- **Modos:** "No rolê" (TV na sala + um celular por pessoa) é o primeiro. "Em casa" (online, com câmera) aparece como "em breve"; o modo é um parâmetro da sala (`GameMode`).
- **TV como âncora:** quem abre o site na TV só cria a sala, sem poder especial. A rota curta `/improvisa/tv` cria a sala sozinha e mostra QR code e código de 4 letras; recarregar a TV volta para a mesma sala.
- **Papéis:** apresentador e **assistente** (passa os slides quando o apresentador pede) sorteados ou votados entre todos; o resto é plateia. A plateia também pode votar para pular o slide (maioria simples).
- **Gênero:** os jogadores votam no gênero (terror, documentário, pitch…); uma roleta sorteia entre os mais votados e depois o tema dentro do gênero.
- **Slides:** corrente paralela (estilo Gartic Phone). Cada jogador tem um deck "dono"; a cada rodada cada um escreve um slide para o deck de outra pessoa, vendo só o slide anterior.
- **Regra de ouro:** o conteúdo dos slides só sai do servidor quando liberado.
- **Chat da live:** canto da TV, fundo transparente, mensagens e reações que sobem e somem. "Espectadores fantasmas" entram quando o chat esfria (modelos de frases primeiro; IA depois, com os modelos como plano B).

## O que já existe (M0 + M1)

Partida completa jogável: lobby com "Estou pronto" → votação do gênero → roleta → criação dos slides em rodadas → apresentações (uma por jogador) → fim e "Jogar de novo".

| Peça | Onde |
| --- | --- |
| Tipos, protocolo, gêneros/temas e regras do jogo como funções puras (`apply`/`tick`), testadas | `packages/improvisa` |
| Sala `improvisa` no Colyseus (TV + jogadores, reconexão por token, tarefas privadas) e `GET /improvisa/rooms/:code` | `apps/server/src/ImprovisaRoom.ts` |
| Landing animada, escolha de modo, criar/entrar em sala | `apps/web/src/app/improvisa` |
| Telas da TV (uma por fase) e do celular | `apps/web/src/components/improvisa/TvViews.tsx`, `PhoneViews.tsx` |
| Testes de integração do servidor (inclui partida inteira e vazamento de slides) | `apps/server/src/improvisa.test.ts` |
| Teste de ponta a ponta com navegadores (landing → sala → partida inteira) | `apps/web/e2e/improvisa.cjs` |

Rotas: `/improvisa` (landing) · `/improvisa/jogar` (modo) · `/improvisa/jogar/role` (criar ou entrar) · `/improvisa/tv` (telão) · `/improvisa/entrar` (código no celular) · `/improvisa/p/CÓDIGO` (celular).

Rodar: `npm run dev:server` e `npm run dev:web`, depois `BASE=http://localhost:3000 node apps/web/e2e/improvisa.cjs`.

### Regras (M1 + correções da pesquisa)

- **Começo:** a partida começa quando todos os conectados (mínimo 3, máximo 12) apertam "Estou pronto". Quem está sem conexão fica de fora. Depois de começar, ninguém novo entra.
- **Gênero:** 5 das 12 opções sorteadas; votação de 15 s (acaba antes se todos votarem). A roleta (5 s) sorteia entre os mais votados (sem votos, entre todos).
- **Criação (corrente paralela):** **5 slides por apresentação**, com qualquer número de jogadores. Na rodada `r`, o jogador de posição `a` escreve para o deck `deckFor(a, r, n)`: nunca o próprio, e cada deck recebe um autor por rodada (com poucos jogadores o mesmo autor volta, mas nunca em sequência). Rodada 1 (60 s) abre com um tema sorteado do gênero; as demais (45 s) mostram só o slide anterior. A rodada 4 é a **virada**: o autor recebe um destino sorteado (ex.: "A lua", "O BBB") e precisa levar a história até lá; a 5 fecha. Quando 80% já entregaram, o resto tem só mais 10 s ("última chamada"). Quem não entrega recebe um slide-curinga engraçado. Botão "💡 Me dá uma ideia" sorteia uma virada do gênero.
- **Apresentação:** ordem sorteada, no máximo 6 apresentações por partida; cada jogador apresenta o próprio deck. Assistente sorteado entre os outros. Cada slide fica **20 s** na TV (barra de tempo) e passa sozinho; o assistente pode adiantar depois de 4 s, e a plateia (todos menos o apresentador) pula por maioria simples, também depois de 4 s. Apresentador que some por mais de 20 s perde a vez; assistente que some é sorteado de novo.
- **Segredo:** o servidor só manda a cada autor a própria tarefa (o destino da virada só vai ao autor da rodada dela) e à sala só o slide da vez.
- **Moderação básica:** apelidos com palavrões são recusados e palavrões nos slides viram `m****` (`moderation.ts`). O aviso "o que você escrever aparece na TV" fica na tela de criação.

## Conteúdo dos gêneros

12 gêneros em `packages/improvisa/src/content/*.ts`: Documentário, Terror, Pitch de startup, Aula de escola, Fofoca, Receita de cozinha, Narração de esporte, Roteiro de viagem, Teleshopping, Telejornal, Reality show e Origem de super-herói. Cada um tem frase de apresentação, 24 temas, 20 viradas, 14 provocações da plateia (para o chat do M2, com `{slide}`) e 5 histórias de exemplo com 6 slides montados (360 no total). A régua de qualidade é `content.test.ts`. A galeria `/improvisa/exemplos` mostra tudo. Os destinos de virada, comuns a todos os gêneros, ficam em `pivots.ts`.

Como foi feito: 5 agentes em sequência (mecânica e mercado → referências → histórias → slides → revisão). As pesquisas estão em [`docs/research/mecanica.md`](research/mecanica.md) (regras do nosso jogo, jogos parecidos, 22 correções priorizadas) e [`docs/research/referencias.md`](research/referencias.md) (estrutura de cada gênero, cuidados de conteúdo).

## Próximos marcos

- **M2:** chat da live sobre a apresentação, reações (⭐ 👍 😂 🔥), espectadores fantasmas (já temos as `prompts` de cada gênero) e outras ferramentas de caos da plateia.
- **M3:** resultado (estrelas, melhor slide, melhor virada) e revelação da corrente com os autores, estilo Gartic Phone. O resto da lista de correções P1/P2 da pesquisa (ajuda ao apresentador, rascunho do slide, entrada tardia como plateia) também cabe aqui.
- **M4:** imagens além de emoji, mais gêneros e temas, IA nas mensagens do sistema.

## Pendências

- A landing está em `/improvisa` porque `/` ainda é o Cronobeat. Quando o Improvisa virar o site principal, é só mover.
- O servidor guarda as salas em memória (no plano gratuito do Render, dorme depois de 15 min parado).
