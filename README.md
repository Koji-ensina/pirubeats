# pirubeats · Cronobeat

Releitura do Hitster para jogar com os amigos no navegador: o anfitrião é o DJ (celular ligado na caixa de som), os outros entram pelo QR code, e cada um encaixa a música na sua linha do tempo. Primeiro a juntar 10 cartas vence.

Plano completo: [doc do plano](https://claude.ai/artifact/T6Zj1kVrwj5GQvU6MC82jE). Divisão do trabalho: [`docs/ORCHESTRATION.md`](docs/ORCHESTRATION.md).

## Estrutura

| Pasta | O que é |
| --- | --- |
| `packages/shared` | Contrato: tipos, protocolo de mensagens, constantes de regra. Todo mundo importa daqui. |
| `packages/engine` | Regras do jogo como funções puras (sem rede), testadas com Vitest. |
| `packages/text` | Normalização de texto, comparação aproximada de respostas, limpeza de títulos do YouTube. |
| `packages/importer` | "Use sua playlist": lê Deezer/YouTube/texto, casa com o Deezer, acha o ano no MusicBrainz. |
| `apps/server` | Servidor de salas (Node + Colyseus) que envolve o engine. |
| `apps/web` | Site Next.js: telas dos jogadores e painel do DJ. |
| `data` | Catálogo básico (`catalog.json`) com as músicas revisadas. |

## Rodar

```bash
npm install
npm test
npm run dev:server   # porta 2567
npm run dev:web      # porta 3000
```
