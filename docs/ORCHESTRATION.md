# Orquestração do MVP

O MVP do plano foi dividido em frentes que rodam em paralelo, cada uma numa sessão própria do Claude Code com o modelo mais adequado ao tipo de trabalho. Uma sessão orquestradora mantém o contrato, integra os ramos e revisa.

## Sessões

| Sessão | Modelo | Por quê esse modelo | Pastas que é dona | Ramo |
| --- | --- | --- | --- | --- |
| Orquestrador | Opus | Decisões de arquitetura, contrato, merge e revisão | `packages/shared`, `docs/`, arquivos da raiz | `ccr-57c92c95-r2zmxx` |
| Engine + servidor | Opus | Regras com muitos casos de borda (desafio, roubo, fichas, tempo), informação escondida e reconexão: erro aqui estraga a partida | `packages/engine`, `apps/server` | `cronobeat/engine-server` |
| Site | Sonnet | Muito código de interface bem conhecido (Next.js, dnd-kit, Framer Motion, players de mídia); volume alto, risco lógico baixo | `apps/web` | `cronobeat/web` |
| Importador + catálogo | Sonnet | Integração com APIs (Deezer, MusicBrainz, YouTube), limites de taxa e curadoria de dados | `packages/importer`, `data/` | `cronobeat/importer-catalog` |
| Texto | Haiku | Funções pequenas, bem especificadas e testáveis (normalização, comparação aproximada, limpeza de títulos) | `packages/text` | `cronobeat/text` |

Regra: cada sessão só edita as pastas de que é dona. Mudança no contrato (`packages/shared`) é pedida ao orquestrador; enquanto isso, a sessão pode declarar um tipo local e anotar a pendência no relatório final. Conflitos em `package-lock.json` são resolvidos pelo orquestrador no merge (ele regenera o arquivo).

## Contrato

- `packages/shared/src/types.ts`: `Song`, `PublicRoomState`, `RoomConfig`, `RULES`, `DEFAULT_CONFIG`.
- `packages/shared/src/protocol.ts`: `ClientMessages` (navegador → servidor), `ServerMessages` (servidor → navegador), `DjPlayCommand`, `JoinOptions`, `ROOM_NAME`.
- Regra de ouro: artista, título e ano da carta em jogo só saem do servidor (a) na mensagem `djPlay` para o DJ, e só com `nowPlaying` quando a fonte é YouTube, ou (b) no estado público na fase `reveal`.

## APIs entre pacotes

- `@cronobeat/text` (Haiku) exporta: `normalize`, `similarity`, `matchesAnswer`, `cleanYouTubeTitle`, `slugify`.
- `@cronobeat/engine` (Opus) exporta funções puras: criar partida, aplicar ação, avançar o relógio, projetar o estado público e listar efeitos (ex.: mandar `djPlay`). Usa `matchesAnswer` de `@cronobeat/text` para os palpites.
- `@cronobeat/importer` (Sonnet) exporta: ler playlist (Deezer, YouTube, texto), casar com o Deezer, achar o ano, e um armazenamento de correções de ano.
- `apps/server` serve a sala Colyseus (estado enviado pela mensagem `state`, em JSON simples), busca a URL fresca da prévia do Deezer na hora de tocar, e expõe HTTP: `GET /decks`, `GET /decks/:id`, `PUT /decks/:id` (salva revisão de anos). As rotas `POST /import` e `GET /import/:id` são ligadas ao importador pelo orquestrador na integração.
- Regras detalhadas: [`docs/RULES.md`](RULES.md).

## Ordem de integração

1. Texto (Haiku) — é a mais curta e o engine depende dela.
2. Engine + servidor e Importador + catálogo.
3. Site, ligado ao servidor real.
4. Orquestrador: merge, teste de ponta a ponta com navegadores simulados (Playwright), ajustes.

## Status

Atualizado pelo orquestrador a cada merge.

| Frente | Status |
| --- | --- |
| Base do monorepo e contrato | feito |
| Texto (Haiku) | integrado: 99 testes; regra de dupla só para artista |
| Engine + servidor (Opus) | integrado: 61 testes + 6 de contrato; usa `@cronobeat/text` |
| Site (Sonnet) | integrado: build ok; partida real com 3 navegadores passa (`apps/web/e2e/real.cjs`) |
| Importador + catálogo (Sonnet) | integrado: 211 músicas em 4 pacotes (30 com vídeo); 2ª revisão de anos pelo orquestrador em `data/catalog-review.md` |
| Rotas `/import` no servidor | feito: `POST /import`, `GET /import/:id`, revisão salva por `PUT /decks/:id` e correções em `data/year-overrides.json` |
| Publicação | `render.yaml` + `docs/DEPLOY.md` |

## Mudanças de contrato feitas na integração

- `PublicRoomState`: `answered`, `paused`, `endReason`.
- `DjPlayCommand.youtubeAltId`.
- `matchesAnswer(guess, target, { kind })`: a regra de dupla ("xororo" vale por "Chitãozinho e Xororó") só vale para artista.
- `packages/shared` sem `.js` nos imports.
- `PUT /decks/:id` aceita também `[{ songId, year }]` de uma importação terminada (tela de revisão).

## Pendências

- Cruzar o catálogo com o MusicBrainz (não respondeu em nenhum ambiente de nuvem); os anos são revisão manual.
- Pacote sertanejo-pagode-axé pequeno (18) e pop internacional grande (110): o baralho "basic" sorteia sem ponderar.
- Testar em celular de verdade: som (YouTube e Deezer), QR code e reconexão.
