# Prompt de passagem: continuar o Improvisa

Cole o texto abaixo (tudo dentro do bloco) na ferramenta que vai continuar o projeto.

````text
Você vai continuar o desenvolvimento do "Improvisa", um jogo web de festa no estilo "karaokê de PowerPoint" (apresentação surpresa). Responda e escreva todo o conteúdo do jogo em português do Brasil.

## O jogo
Várias pessoas na mesma sala, uma TV e cada um com o próprio celular. Todos criam slides em corrente (cada um escreve o próximo slide da apresentação de outra pessoa, sem saber o resto). Depois, cada jogador apresenta na TV os slides que nunca viu, enquanto um "assistente" passa os slides e a plateia reage num chat de live. A história começa num tema e precisa "virar" para um assunto sorteado no meio.

## Repositório e branch
- GitHub: koji-ensina/pirubeats. Trabalhe SEMPRE na branch `claude/bold-einstein-hygyav` e faça push só nela. Não abra PR sem pedido explícito.
- Monorepo npm workspaces (Node >= 22, TypeScript estrito, Vitest). O repo também tem outro jogo, o Cronobeat: NÃO altere nada dele.
- Leia primeiro: `docs/IMPROVISA.md` (regras e estado atual), `docs/research/mecanica.md` (22 melhorias priorizadas) e `docs/research/referencias.md` (estrutura de cada gênero e cuidados de conteúdo).

## Arquitetura (o que já existe e funciona)
- `packages/improvisa`: motor PURO do jogo (`apply(state, action, now)` e `tick(state, now)` devolvem novo estado; RNG determinístico guardado no estado). Arquivos: `src/game.ts`, `types.ts`, `lobby.ts`, `moderation.ts`, `pivots.ts`, `genres.ts` e `content/*.ts` (12 gêneros). Testes: `game.test.ts`, `lobby.test.ts`, `content.test.ts` (régua de qualidade do conteúdo).
- `apps/server`: Colyseus. Sala `improvisa` em `src/ImprovisaRoom.ts` (o id da sala é o código de 4 letras). Estado público por mensagem `state`, tarefa privada por mensagem `task`, reconexão por token. ATENÇÃO: tipos novos de mensagem do cliente precisam entrar na lista `CLIENT_MESSAGES` do arquivo.
- `apps/web`: Next.js 16 (use `--webpack`), React 19. Rotas `/improvisa`, `/improvisa/jogar`, `/improvisa/tv`, `/improvisa/entrar`, `/improvisa/p/[code]`, `/improvisa/exemplos`. Componentes em `src/components/improvisa/` (LivingRoom, TvViews, PhoneViews, JoinForm), conexão em `src/lib/improvisa/`.
- Demo de um aparelho só: `packages/improvisa/demo/` (roda o motor no navegador com bots). `node packages/improvisa/demo/build.mjs` gera `demo/dist/`.

## Estado atual (entregue e testado)
- Landing com sala de estar ilustrada animada, botão JOGAR e escolha de modo ("No rolê" funciona; "Em casa" é só um botão desabilitado "em breve").
- TV cria a sala (QR code + código); celulares entram por QR ou código; lobby com "Estou pronto" (3 a 12 jogadores).
- Votação do gênero (15 s) e roleta; criação em corrente com 5 slides por apresentação (rodada 4 é a "virada" com destino sorteado); apresentações com 20 s por slide, assistente sorteado, pular por maioria simples; slide-curinga para quem não entrega; última chamada; teto de 6 apresentações.
- 12 gêneros, cada um com 24 temas, 20 viradas, 14 provocações da plateia e 5 histórias de exemplo (360 slides).
- Avaliação ao fim de cada apresentação, prêmios (melhor apresentação, slide e virada) e revelação da corrente com os autores.
- Chat da live (mensagens e reações), espectadores fantasmas (frases prontas do gênero quando o chat esfria) e caos da plateia (pergunta fixada, chuva de emojis, voltar slide).
- Moderação básica: palavrões em apelidos são recusados e nos slides viram `m****`.
- Verificação do último estado: `npm test` (319 testes), `npm run typecheck`, e2e com Playwright em `apps/web/e2e/improvisa.cjs`.

## Decisões que valem para tudo
1. NENHUM modelo de IA em tempo de execução. Todo conteúdo é preset (temas, viradas, provocações, histórias, fantasmas, frases de sistema). Para ampliar o conteúdo, escreva mais itens à mão em `packages/improvisa/src/content/*.ts` e mantenha `content.test.ts` verde.
2. Slides futuros nunca saem do servidor antes da hora; cada autor só recebe a própria tarefa; a TV só vê o slide da vez. Não quebre isso (há testes de vazamento).
3. A TV é só uma "âncora": quem a abre apenas cria a sala, sem poder especial.
4. O modo "Em casa" (online com câmera) NÃO é para implementar agora.
5. Conteúdo leve e seguro para festa entre amigos: sem política partidária, tragédias reais, sexo, violência explícita, estereótipos nem piadas com aparência/deficiência/luto.

## O que fazer a seguir (nesta ordem)
1. **(FEITO) M3, resultado final:** avaliação ao fim de cada apresentação (estrelas, slide favorito, virada colou), prêmios e revelação da corrente. Detalhes em `docs/IMPROVISA.md`.
2. Itens P1/P2 de `docs/research/mecanica.md` ainda abertos: ajuda ao apresentador (dica de tom/gênero na tela dele), rascunho do slide em localStorage, entrada tardia como plateia, contagem 3-2-1 na abertura, melhor uso da TV em vários tamanhos.
3. Mais conteúdo preset: mais gêneros e mais frases de fantasma e de sistema (por exemplo, reagir a eventos como pergunta fixada ou slide voltado), sempre à mão.
4. Polimento visual da landing e da TV (mais personagens e reações no hover) e sons opcionais.
5. Deploy: o servidor Colyseus e o site precisam de hospedagem para jogar de qualquer lugar. Veja `docs/DEPLOY.md` (do Cronobeat) como ponto de partida.

## Como trabalhar
- `npm install`; servidor: `npm run dev:server`; site: `npm run dev` (em `apps/web`, porta 3000); testes: `npm test`; tipos: `npm run typecheck`; build do site: `next build --webpack` (pare o dev antes).
- `npm run lint` do site falha por um erro antigo em `GameProvider.tsx` (Cronobeat); rode `npx eslint src/app/improvisa src/components/improvisa` dentro de `apps/web`.
- Para cada mudança de regra: teste no motor (`game.test.ts`), teste de integração do servidor (`apps/server/src/improvisa.test.ts`) e, se mexer nas telas, o e2e (`BASE=http://localhost:3000 OUT=<pasta> node apps/web/e2e/improvisa.cjs`, com servidor e site rodando). Confira screenshots da TV (1920x1080) e do celular (390x844).
- Tipos: `ClientMessages`/`ServerMessages` em `packages/improvisa/src/types.ts` são o contrato; atualize os dois lados.
- Commits pequenos e em português, terminando com a atribuição que a sua ferramenta exigir. Não suba arquivos de segredo.

Comece lendo `docs/IMPROVISA.md`, rode `npm test` para confirmar que tudo está verde e então implemente o item 2. Ao terminar cada marco, faça um resumo curto do que mudou e do que ficou pendente.
````
